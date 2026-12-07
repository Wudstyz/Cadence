# Sources des documents

Les fichiers Word du dossier `docs/` sont produits à partir de ces textes :

```bash
cd docs
for f in cahier-des-charges DAT presentation guide-complet; do
  pandoc sources/Cadence-$f.md -o Cadence-$f.docx --reference-doc=sources/modele.docx --columns=20
done
```

Modifier le texte ici, puis relancer la commande.
