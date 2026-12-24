import io
import random
import tempfile
import uuid
from collections import Counter
from pathlib import Path

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.urls import reverse
from PIL import Image

from .models import Config, Draw, DrawError, Participant, draw_next, get_state


def people(n):
    return [Participant.objects.create(name=f"P{i}") for i in range(n)]


def outsider():
    """Un proprietario che non è fra quelli in gioco, se c'è; altrimenti uno a caso."""
    state = get_state()
    ids = [p["id"] for p in state["participants"]]
    return next((pk for pk in ids if pk not in state["pool"]), random.choice(ids))


def draw_one(owner=None):
    return draw_next(uuid.uuid4(), owner or outsider()).participant_id


def draw_all(n):
    return [draw_one() for _ in range(n)]


class RuleTests(TestCase):
    def test_ten_people_sixteen_gifts(self):
        everyone = {p.pk for p in people(10)}
        first = draw_all(10)
        self.assertEqual(set(first), everyone)
        state = get_state()
        self.assertEqual((state["round"], set(state["pool"])), (2, everyone))
        last = draw_all(6)
        self.assertEqual(len(set(last)), 6)
        self.assertTrue(get_state()["finished"])
        with self.assertRaises(DrawError):
            draw_one()
        self.assertEqual(Draw.objects.count(), 16)

    def test_repeats_allowed_only_after_first_round(self):
        Config.objects.create(pk=1, total_gifts=60, repeat_after_first_round=True)
        people(3)
        self.assertEqual(len(set(draw_all(3))), 3)
        for _ in range(20):
            draw_all(1)
            self.assertEqual(len(get_state()["pool"]), 3)

    def test_newcomer_joins_the_current_draws(self):
        people(3)
        draw_all(3)
        late = Participant.objects.create(name="Tardi")
        self.assertEqual(get_state()["pool"], [late.pk])

    def test_needs_two_people(self):
        people(1)
        with self.assertRaises(DrawError):
            draw_one()

    def test_draw_is_spread_evenly(self):
        ids = [p.pk for p in people(4)]
        wins = Counter()
        for _ in range(400):
            wins[draw_one(ids[0])] += 1
            Draw.objects.all().delete()
        self.assertEqual(wins[ids[0]], 0)
        for pk in ids[1:]:
            self.assertGreater(wins[pk], 50)


class OwnerTests(TestCase):
    def test_thirteen_people_never_win_their_own(self):
        for _ in range(15):
            Participant.objects.all().delete()
            ids = [p.pk for p in people(13)]
            gifts = ids + random.sample(ids, 3)
            random.shuffle(gifts)
            while gifts:
                pool = get_state()["pool"]
                if len(pool) == 1 and gifts[0] == pool[0] and len(gifts) > 1:
                    with self.assertRaises(DrawError):
                        draw_one(gifts[0])
                    other = next((g for g in gifts if g != pool[0]), None)
                    if other is None:
                        break  # restano solo regali suoi
                    gifts.remove(other)
                    gifts.insert(0, other)
                owner = gifts.pop(0)
                if gifts:
                    self.assertNotEqual(draw_one(owner), owner)
                else:
                    draw_one(owner)
            Draw.objects.all().delete()

    def test_very_last_gift_goes_to_whoever_is_left(self):
        Config.objects.create(pk=1, total_gifts=2)
        a, b = [p.pk for p in people(2)]
        self.assertEqual(draw_one(a), b)
        self.assertEqual(draw_one(a), a)

    def test_owner_is_required(self):
        people(3)
        r = self.client.post(reverse("draw"), {"token": uuid.uuid4()})
        self.assertEqual(r.status_code, 409)
        self.assertIn("ricarica", r.json()["error"])


class ViewTests(TestCase):
    def test_same_token_draws_once(self):
        owner = people(3)[0].pk
        token = str(uuid.uuid4())
        a = self.client.post(reverse("draw"), {"token": token, "owner": owner}).json()
        b = self.client.post(reverse("draw"), {"token": token, "owner": owner}).json()
        self.assertEqual((a["winner"], a["gift"]), (b["winner"], b["gift"]))
        self.assertEqual(Draw.objects.count(), 1)

    def test_draw_errors(self):
        self.assertEqual(self.client.post(reverse("draw"), {"token": "x"}).status_code, 400)
        self.assertEqual(self.client.post(reverse("draw"), {"token": uuid.uuid4()}).status_code, 409)
        self.assertEqual(self.client.get(reverse("draw")).status_code, 405)

    def test_total_cannot_go_below_given(self):
        people(3)
        draw_all(2)
        r = self.client.post(reverse("manage"), {"total_gifts": 1})
        self.assertContains(r, "già stati estratti 2")
        self.assertEqual(Config.load().total_gifts, 16)

    def test_winner_cannot_be_deleted_until_undo(self):
        p = people(2)
        winner = draw_all(1)[0]
        self.client.post(reverse("participant_delete", args=[winner]))
        self.assertEqual(Participant.objects.count(), len(p))
        self.client.post(reverse("undo"))
        self.client.post(reverse("participant_delete", args=[winner]))
        self.assertEqual(Participant.objects.count(), 1)

    def test_reset(self):
        people(3)
        draw_all(3)
        self.client.post(reverse("reset"))
        self.assertEqual(get_state()["given"], 0)

    def test_photo_upload_replace_and_reject(self):
        with tempfile.TemporaryDirectory() as tmp, override_settings(MEDIA_ROOT=Path(tmp)):
            def post(url, content):
                return self.client.post(url, {"name": "Anna", "photo": SimpleUploadedFile("a.png", content)})

            buf = io.BytesIO()
            Image.new("RGB", (900, 1600), "red").save(buf, "PNG")
            post(reverse("participant_new"), buf.getvalue())
            anna = Participant.objects.get()
            self.assertEqual((anna.photo.width, anna.photo.height), (720, 720))
            r = self.client.get(get_state()["participants"][0]["photo"])
            self.assertEqual(r["Content-Type"], "image/jpeg")
            r.close()
            edit = reverse("participant_edit", args=[anna.pk])
            post(edit, buf.getvalue())
            self.assertEqual(len(list(Path(tmp).iterdir())), 1)
            self.assertContains(post(edit, b"<svg/>"), "non si riesce a leggere")
            self.client.post(edit, {"name": "Anna B"})
            anna.refresh_from_db()
            self.assertEqual(anna.name, "Anna B")
            self.assertTrue(anna.photo)
        self.assertEqual(self.client.get("/foto/secret_key").status_code, 404)


class RigTests(TestCase):
    def act(self, pk, action):
        self.assertRedirects(self.client.post(reverse("rig"), {"id": pk, "action": action}), reverse("rig"))

    def test_held_never_wins_until_told(self):
        for _ in range(20):
            Participant.objects.all().delete()
            ids = [p.pk for p in people(10)]
            self.act(ids[0], "hold")
            self.assertNotIn(ids[0], draw_all(6))
            self.act(ids[0], "next")
            self.assertEqual(draw_all(1), [ids[0]])
            person = Participant.objects.get(pk=ids[0])
            self.assertFalse(person.held or person.next_up)
            draw_all(9)
            self.assertTrue(get_state()["finished"])
            Draw.objects.all().delete()

    def test_last_one_in_the_round_comes_out_and_stays_held(self):
        ids = [p.pk for p in people(10)]
        self.act(ids[3], "hold")
        self.assertEqual(draw_all(10)[-1], ids[3])
        self.assertNotIn(ids[3], draw_all(6))

    def test_next_waits_when_the_gift_is_their_own(self):
        ids = [p.pk for p in people(5)]
        self.act(ids[0], "hold")
        self.act(ids[0], "next")
        self.assertNotEqual(draw_one(ids[0]), ids[0])
        self.assertTrue(Participant.objects.get(pk=ids[0]).next_up)
        self.assertEqual(draw_one(ids[1]), ids[0])

    def test_only_one_next_and_cancel(self):
        a, b = [p.pk for p in people(2)]
        self.act(a, "next")
        self.act(b, "next")
        self.assertEqual(list(Participant.objects.filter(next_up=True).values_list("pk", flat=True)), [b])
        self.act(b, "cancel")
        self.assertFalse(Participant.objects.filter(next_up=True).exists())

    def test_cannot_force_who_already_won_this_round(self):
        people(3)
        winner = draw_all(1)[0]
        self.act(winner, "next")
        self.assertFalse(Participant.objects.get(pk=winner).next_up)

    def test_nothing_shows_elsewhere(self):
        ids = [p.pk for p in people(3)]
        before = get_state()
        self.act(ids[0], "hold")
        self.act(ids[1], "next")
        self.assertEqual(get_state(), before)
        for url in (reverse("home"), reverse("manage")):
            self.assertNotContains(self.client.get(url), "forzatura")


@override_settings(RICICLONE_PIN="2512")
class PinTests(TestCase):
    def setUp(self):
        cache.clear()

    def test_everything_is_behind_the_pin(self):
        for url in ("/", "/gestione/", "/forzatura/", "/foto/x.jpg"):
            self.assertRedirects(self.client.get(url), reverse("pin"))
        self.client.post(reverse("pin"), {"pin": "0000"})
        self.assertEqual(self.client.get("/").status_code, 302)
        self.client.post(reverse("pin"), {"pin": "2512"})
        self.assertEqual(self.client.get("/").status_code, 200)

    def test_too_many_errors(self):
        for _ in range(20):
            self.client.post(reverse("pin"), {"pin": "0000"})
        self.assertContains(self.client.post(reverse("pin"), {"pin": "2512"}), "Troppi tentativi")
