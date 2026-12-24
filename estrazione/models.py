import secrets
import uuid

from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models, transaction


class Config(models.Model):
    """Una sola riga (pk=1) con le regole della serata."""

    total_gifts = models.PositiveSmallIntegerField(
        "Regali in totale", default=16,
        validators=[MinValueValidator(1), MaxValueValidator(200)],
    )
    repeat_after_first_round = models.BooleanField(
        "Dal secondo giro si può vincere più volte", default=False,
    )

    @classmethod
    def load(cls):
        return cls.objects.get_or_create(pk=1)[0]


class Participant(models.Model):
    name = models.CharField("Nome", max_length=24)
    photo = models.ImageField("Foto", blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    # Pagina /forzatura/. Non compaiono mai in get_state(), che arriva al browser.
    held = models.BooleanField(default=False)
    next_up = models.BooleanField(default=False)

    class Meta:
        ordering = ["created_at", "pk"]

    def __str__(self):
        return self.name


class Draw(models.Model):
    gift_number = models.PositiveSmallIntegerField(unique=True)
    participant = models.ForeignKey(Participant, on_delete=models.PROTECT, related_name="draws")
    # Chi ha portato il regalo. Vuoto nelle estrazioni fatte prima di questa regola.
    owner = models.ForeignKey(
        Participant, on_delete=models.SET_NULL, null=True, related_name="brought",
    )
    # Generato dal telefono: se la rete cade e la richiesta riparte, il
    # sorteggio non si ripete.
    token = models.UUIDField(unique=True, default=uuid.uuid4)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["gift_number"]


class DrawError(Exception):
    """Estrazione impossibile; il messaggio è pensato per essere mostrato."""


def current_round(wins, repeat_after_first_round):
    """Regola dei giri: dato {id: regali vinti}, restituisce (giro, id in gioco).

    Primo giro: solo chi non ha ancora vinto. Quando hanno vinto tutti si
    riparte tutti in gioco; da lì, a seconda dell'impostazione, ognuno vince
    al massimo una volta per giro oppure resta sempre in gioco.
    """
    if not wins:
        return 1, []
    fewest = min(wins.values())
    if fewest >= 1 and repeat_after_first_round:
        return 2, list(wins)
    return fewest + 1, [pk for pk, n in wins.items() if n == fewest]


def get_state():
    config = Config.load()
    gifts = {}
    for draw in Draw.objects.all():
        gifts.setdefault(draw.participant_id, []).append(draw.gift_number)
    participants = list(Participant.objects.all())
    given = sum(len(g) for g in gifts.values())
    round_number, pool = current_round(
        {p.pk: len(gifts.get(p.pk, [])) for p in participants},
        config.repeat_after_first_round,
    )
    return {
        "given": given,
        "total": config.total_gifts,
        "round": round_number,
        "pool": pool,
        "finished": given >= config.total_gifts,
        "participants": [
            {
                "id": p.pk,
                "name": p.name,
                "photo": f"/foto/{p.photo.name}" if p.photo else None,
                "gifts": gifts.get(p.pk, []),
            }
            for p in participants
        ],
    }


def without_owner(state, owner_id):
    """Chi può vincere un regalo portato da owner_id: tutti quelli in gioco tranne lui."""
    others = [pk for pk in state["pool"] if pk != owner_id]
    if others or state["given"] + 1 >= state["total"]:
        return others or state["pool"]  # l'ultimissimo regalo va a chi resta
    raise DrawError("In questo giro resta solo chi ha portato il regalo: scegline uno di un altro.")


def pick_winner(pool):
    """Sorteggia fra chi è in gioco, rispettando le scelte fatte in /forzatura/."""
    players = Participant.objects.filter(pk__in=pool)
    chosen = players.filter(next_up=True).first()
    if chosen:
        chosen.held = chosen.next_up = False
        chosen.save(update_fields=["held", "next_up"])
        return chosen.pk
    free = list(players.filter(held=False).values_list("pk", flat=True))
    # Se nel giro restano solo prenotati ne esce uno: far vincere qualcuno che
    # sulle schede è già barrato si noterebbe.
    return secrets.choice(free or pool)


@transaction.atomic
def draw_next(token, owner_id):
    """Sorteggia il prossimo regalo. Lo stesso token dà sempre lo stesso esito."""
    already = Draw.objects.filter(token=token).first()
    if already:
        return already
    state = get_state()
    if len(state["participants"]) < 2:
        raise DrawError("Servono almeno due partecipanti.")
    if state["finished"]:
        raise DrawError("I regali sono finiti!")
    if owner_id not in [p["id"] for p in state["participants"]]:
        raise DrawError("Scegli di chi è il regalo. Se non lo vedi, ricarica la pagina.")
    return Draw.objects.create(
        owner_id=owner_id,
        gift_number=state["given"] + 1,
        participant_id=pick_winner(without_owner(state, owner_id)),
        token=token,
    )
