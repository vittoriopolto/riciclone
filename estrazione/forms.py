import io
import uuid

from django import forms
from django.core.files.base import ContentFile
from PIL import Image, ImageOps

from .models import Config, Draw, Participant

PHOTO_SIZE = 720
MAX_UPLOAD = 15 * 1024 * 1024


def square_jpeg(upload):
    """Raddrizza, ritaglia al centro e ricodifica: via anche i metadati (GPS)."""
    upload.seek(0)
    with Image.open(upload, formats=["JPEG", "PNG", "WEBP"]) as img:
        img = ImageOps.exif_transpose(img).convert("RGB")
        img = ImageOps.fit(img, (PHOTO_SIZE, PHOTO_SIZE), Image.Resampling.LANCZOS)
    out = io.BytesIO()
    img.save(out, "JPEG", quality=86)
    return ContentFile(out.getvalue(), name=f"{uuid.uuid4().hex}.jpg")


class ParticipantForm(forms.ModelForm):
    photo = forms.FileField(required=False)

    class Meta:
        model = Participant
        fields = ["name"]

    def clean_photo(self):
        upload = self.cleaned_data["photo"]
        if not upload:
            return None
        if upload.size > MAX_UPLOAD:
            raise forms.ValidationError("La foto è troppo pesante (massimo 15 MB).")
        try:
            return square_jpeg(upload)
        except Exception:  # Pillow solleva eccezioni diverse a seconda del file
            raise forms.ValidationError("Questa foto non si riesce a leggere: prova con un JPG o un PNG.")

    def save(self, commit=True):
        old = self.instance.photo.name if self.instance.photo else None
        new = self.cleaned_data["photo"]
        if new:
            self.instance.photo = new
        participant = super().save(commit)
        if new and old:
            participant.photo.storage.delete(old)
        return participant


class ConfigForm(forms.ModelForm):
    class Meta:
        model = Config
        fields = ["total_gifts", "repeat_after_first_round"]

    def clean_total_gifts(self):
        total = self.cleaned_data["total_gifts"]
        given = Draw.objects.count()
        if total < given:
            raise forms.ValidationError(f"Ne sono già stati estratti {given}: non possono essere di meno.")
        return total
