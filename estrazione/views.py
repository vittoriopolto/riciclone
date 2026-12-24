import re
import uuid

from django.conf import settings
from django.contrib import messages
from django.db import transaction
from django.http import FileResponse, Http404, JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.templatetags.static import static
from django.views.decorators.http import require_GET, require_POST

from .forms import ConfigForm, ParticipantForm
from .models import Config, Draw, DrawError, Participant, draw_next, get_state
from .pin import is_open, try_pin


@require_GET
def home(request):
    return render(request, "estrazione/home.html", {"state": get_state()})


@require_POST
def draw(request):
    try:
        token = uuid.UUID(request.POST.get("token", ""))
    except ValueError:
        return JsonResponse({"error": "Richiesta non valida."}, status=400)
    try:
        owner = request.POST.get("owner", "")
        result = draw_next(token, int(owner) if owner.isdecimal() else None)
    except DrawError as e:
        return JsonResponse({"error": str(e), "state": get_state()}, status=409)
    return JsonResponse(
        {"winner": result.participant_id, "gift": result.gift_number, "state": get_state()}
    )


@require_GET
def photo(request, name):
    path = settings.MEDIA_ROOT / name
    if not re.fullmatch(r"[0-9a-f]{32}\.jpg", name) or not path.exists():
        raise Http404
    response = FileResponse(path.open("rb"), content_type="image/jpeg")
    # Ogni foto nuova ha un nome nuovo, quindi il telefono può tenerla in cache.
    response["Cache-Control"] = "private, max-age=31536000, immutable"
    return response


def manage(request):
    form = ConfigForm(request.POST or None, instance=Config.load())
    if request.method == "POST" and form.is_valid():
        form.save()
        messages.success(request, "Regole salvate.")
        return redirect("manage")
    return render(request, "estrazione/manage.html", {
        "form": form,
        "participants": Participant.objects.prefetch_related("draws"),
        "draws": Draw.objects.select_related("participant", "owner"),
    })


def participant_edit(request, pk=None):
    participant = get_object_or_404(Participant, pk=pk) if pk else None
    form = ParticipantForm(request.POST or None, request.FILES or None, instance=participant)
    if request.method == "POST" and form.is_valid():
        saved = form.save()
        messages.success(request, f"{saved.name} è in gioco." if not pk else f"{saved.name}: modifiche salvate.")
        return redirect("participant_new" if "another" in request.POST else "manage")
    return render(request, "estrazione/participant.html", {"form": form, "participant": participant})


@require_POST
def participant_delete(request, pk):
    participant = get_object_or_404(Participant, pk=pk)
    if participant.draws.exists():
        messages.error(request, f"{participant.name} ha già vinto un regalo: prima annulla quell'estrazione.")
        return redirect("manage")
    if participant.photo:
        participant.photo.delete(save=False)
    participant.delete()
    messages.success(request, f"{participant.name} non partecipa più.")
    return redirect("manage")


@require_POST
def undo(request):
    last = Draw.objects.last()
    if last:
        last.delete()
        messages.success(request, f"Regalo {last.gift_number} annullato: {last.participant.name} non lo ha più.")
    return redirect("manage")


@require_POST
def reset(request):
    Draw.objects.all().delete()
    messages.success(request, "Estrazioni azzerate: si riparte dal regalo 1.")
    return redirect("manage")


@transaction.atomic
def rig(request):
    if request.method == "POST":
        person = get_object_or_404(Participant, pk=request.POST.get("id") or 0)
        action = request.POST.get("action")
        if action in ("hold", "free"):
            person.held = action == "hold"
            person.next_up = False
        elif action == "next" and person.pk in get_state()["pool"]:
            Participant.objects.update(next_up=False)
            person.next_up = True
        elif action == "cancel":
            person.next_up = False
        person.save(update_fields=["held", "next_up"])
        return redirect("rig")
    state = get_state()
    people = list(Participant.objects.all())
    in_play = [p for p in people if p.pk in state["pool"]]
    for p in people:
        p.in_play = p in in_play
    only_held = in_play and all(p.held for p in in_play) and not any(p.next_up for p in in_play)
    return render(request, "estrazione/rig.html", {
        "people": people,
        "state": state,
        "next_gift": state["given"] + 1,
        "only_held": only_held,
    })


def pin(request):
    if is_open(request):
        return redirect("home")
    error = None
    if request.method == "POST":
        outcome = try_pin(request, request.POST.get("pin", ""))
        if outcome:
            return redirect("home")
        error = "PIN sbagliato, riprova." if outcome is False else "Troppi tentativi: riprova tra dieci minuti."
    return render(request, "estrazione/pin.html", {"error": error})


@require_GET
def manifest(request):
    return JsonResponse({
        "name": "Riciclone",
        "short_name": "Riciclone",
        "lang": "it",
        "start_url": "/",
        "display": "standalone",
        "background_color": "#a81c26",
        "theme_color": "#a81c26",
        "icons": [
            {"src": static(f"estrazione/icon-{s}.png"), "sizes": f"{s}x{s}", "type": "image/png",
             "purpose": "any maskable"}
            for s in (192, 512)
        ],
    }, content_type="application/manifest+json")
