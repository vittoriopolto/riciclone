from whitenoise.storage import CompressedManifestStaticFilesStorage


class StaticStorage(CompressedManifestStaticFilesStorage):
    # Anche i moduli importati da home.js hanno l'hash nel nome: dopo un
    # aggiornamento il telefono non può mescolare file vecchi e nuovi.
    support_js_module_import_aggregation = True
