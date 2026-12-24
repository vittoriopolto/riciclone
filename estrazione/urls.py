from django.urls import path

from . import views

urlpatterns = [
    path("", views.home, name="home"),
    path("estrai/", views.draw, name="draw"),
    path("foto/<str:name>", views.photo, name="photo"),
    path("gestione/", views.manage, name="manage"),
    path("gestione/nuovo/", views.participant_edit, name="participant_new"),
    path("gestione/<int:pk>/", views.participant_edit, name="participant_edit"),
    path("gestione/<int:pk>/elimina/", views.participant_delete, name="participant_delete"),
    path("gestione/annulla/", views.undo, name="undo"),
    path("gestione/azzera/", views.reset, name="reset"),
    path("forzatura/", views.rig, name="rig"),
    path("entra/", views.pin, name="pin"),
    path("manifest.webmanifest", views.manifest, name="manifest"),
]
