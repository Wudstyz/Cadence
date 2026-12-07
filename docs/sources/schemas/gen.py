#!/usr/bin/env python3
"""Schémas du DAT, aux couleurs de Cadence. Usage : python3 gen.py  (produit les PNG à côté, via rsvg-convert)."""
import os, subprocess
from xml.sax.saxutils import escape as E

HERE = os.path.dirname(os.path.abspath(__file__))
FONT = 'Helvetica Neue, Arial, sans-serif'
INK, DIM = '#141b33', '#5b6485'
C = dict(indigo='#4338ca', violet='#7c3aed', pink='#c026d3', orange='#ff8a4c', green='#10b981', blue='#3b82f6',
         teal='#14b8a6', red='#ef4444', yellow='#f59e0b', grey='#64748b')
TINT = dict(indigo='#eef0ff', violet='#f3edff', pink='#fbeafd', orange='#fff1e6', green='#e7f8f1', blue='#e8f1ff',
            teal='#e3f7f5', red='#fdecec', yellow='#fff6df', grey='#f1f4f8')


class Svg:
    def __init__(self, w, h):
        self.w, self.h, self.o = w, h, []
        self.o.append(f'<rect width="{w}" height="{h}" rx="28" fill="#fbfaff" stroke="#e3defa" stroke-width="2"/>')

    def text(self, x, y, s, size=24, color=INK, weight=400, anchor='middle', italic=False):
        st = ' font-style="italic"' if italic else ''
        self.o.append(f'<text x="{x}" y="{y}" font-family="{FONT}" font-size="{size}" font-weight="{weight}" fill="{color}" text-anchor="{anchor}"{st}>{E(s)}</text>')

    def box(self, x, y, w, h, title, lines=(), color='indigo', solid=False, tsize=26, lsize=20):
        fill = C[color] if solid else TINT[color]
        self.o.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="18" fill="{fill}" stroke="{C[color]}" stroke-width="3"/>')
        n = len(lines)
        ty = y + h / 2 + tsize * 0.35 - (n * (lsize + 6)) / 2
        self.text(x + w / 2, ty, title, tsize, '#ffffff' if solid else INK, 700)
        for i, l in enumerate(lines):
            self.text(x + w / 2, ty + (i + 1) * (lsize + 6), l, lsize, '#ffffff' if solid else DIM)

    def group(self, x, y, w, h, title, color='grey'):
        self.o.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="22" fill="none" stroke="{C[color]}" stroke-width="2.5" stroke-dasharray="10 8"/>')
        self.text(x + 18, y + 30, title.upper(), 18, C[color], 700, 'start')

    def arrow(self, x1, y1, x2, y2, label='', color='grey', both=False, lx=None, ly=None, dash=False, lsize=18):
        d = ' stroke-dasharray="9 7"' if dash else ''
        ms = f' marker-start="url(#s-{color})"' if both else ''
        self.o.append(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{C[color]}" stroke-width="3.5"{d} marker-end="url(#a-{color})"{ms}/>')
        if label:
            mx = (x1 + x2) / 2 if lx is None else lx
            my = (y1 + y2) / 2 - 14 if ly is None else ly
            wl = len(label) * lsize * 0.56 + 16
            self.o.append(f'<rect x="{mx - wl / 2}" y="{my - lsize}" width="{wl}" height="{lsize + 4}" rx="8" fill="#fbfaff"/>')
            self.text(mx, my, label, lsize, C[color], 700)

    def pill(self, x, y, w, s, color='orange', size=18):
        self.o.append(f'<rect x="{x}" y="{y}" width="{w}" height="34" rx="17" fill="{C[color]}"/>')
        self.text(x + w / 2, y + 23, s, size, '#ffffff', 700)

    def save(self, name):
        defs = ''.join(
            f'<marker id="a-{k}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="{v}"/></marker>'
            f'<marker id="s-{k}" viewBox="0 0 10 10" refX="1.5" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M10,0 L0,5 L10,10 z" fill="{v}"/></marker>'
            for k, v in C.items())
        svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{self.w}" height="{self.h}" viewBox="0 0 {self.w} {self.h}"><defs>{defs}</defs>{"".join(self.o)}</svg>'
        p = os.path.join(HERE, name + '.svg')
        open(p, 'w', encoding='utf8').write(svg)
        subprocess.run(['rsvg-convert', '-o', os.path.join(HERE, name + '.png'), p], check=True)
        os.remove(p)


# 1 ── vue d'ensemble
def overview():
    s = Svg(1600, 860)
    s.group(40, 40, 400, 500, 'Ceux qui commandent', 'blue')
    s.box(70, 95, 340, 110, 'Tablettes', ['navigateur web'], 'blue')
    s.box(70, 235, 340, 110, 'Application Mac', ['fenêtre Cadence'], 'blue')
    s.box(70, 375, 340, 130, 'Bureau distant', ['par le VPN du site', 'uniquement'], 'blue')
    s.box(600, 190, 400, 300, 'Poste Cadence', ['serveur Node.js 22', 'base SQLite', 'allumé 24 h/24'], 'indigo', solid=True, tsize=36, lsize=22)
    s.group(1160, 40, 400, 780, 'Matériel de l\'exposition', 'orange')
    items = [('Vidéoprojecteurs', 'orange'), ('Écrans Samsung, LG', 'orange'), ('Ordinateurs', 'orange'), ('Lecteurs Waves, BrightSign', 'orange'),
             ('Amplis et processeurs son', 'orange'), ('Multiprises NETIO', 'orange'), ('Autres appareils réseau', 'orange')]
    for i, (t, c) in enumerate(items):
        y = 90 + i * 102
        s.box(1190, y, 340, 80, t, [], c, tsize=22)
        s.arrow(1000, 340, 1184, y + 40, color='orange')
    for y in (150, 290, 440):
        s.arrow(416, y, 594, 320 + (y - 290) * 0.25, color='blue', both=True)
    s.text(520, 120, 'HTTPS', 22, C['blue'], 700)
    s.text(520, 146, 'port 8443', 18, C['blue'])
    s.text(1080, 100, 'commandes', 22, C['orange'], 700)
    s.text(1080, 126, 'réseau local', 18, C['orange'])
    s.box(600, 610, 400, 110, 'Messagerie du site', ['e-mails d\'alerte (facultatif)'], 'green')
    s.arrow(800, 494, 800, 604, color='green')
    s.box(70, 640, 340, 130, 'Applications des postes', ['« ping » de présence', 'toutes les 10 à 30 s'], 'teal')
    s.arrow(416, 690, 640, 496, color='teal', dash=True)
    s.pill(600, 760, 400, 'Aucune connexion vers internet', 'red', 20)
    s.save('01-vue-ensemble')


# 2 ── composants
def components():
    s = Svg(1600, 900)
    rows = [
        ('Interface', 'blue', [('Tablette / Mac', 'page unique, sans bibliothèque')], 60),
        ('Accès', 'violet', [('API HTTPS', 'app.js'), ('Comptes et codes', 'auth.js'), ('Journal', 'audit.js'), ('Certificat', 'tls.js')], 215),
        ('Cœur', 'indigo', [('Planificateur', 'scheduler.js'), ('Calendrier', 'calendar.js'), ('Scènes', 'scenes.js'), ('Superviseur', 'supervisor.js'), ('Parc', 'fleet.js')], 370),
        ('Services', 'green', [('Consommation', 'energy.js'), ('Rapports', 'report.js, pdf.js'), ('Alertes e-mail', 'mailer.js'), ('Modèles', 'profiles.js')], 525),
        ('Pilotes', 'orange', [('PJLink', ''), ('Samsung', ''), ('LG', ''), ('NETIO', ''), ('PC', ''), ('BrightSign', ''), ('Générique', '')], 680),
    ]
    for name, color, items, y in rows:
        s.group(40, y, 1520, 135, name, color)
        n = len(items)
        gap = 20
        w = (1480 - 180 - gap * (n - 1)) / n
        for i, (t, sub) in enumerate(items):
            s.box(220 + i * (w + gap), y + 28, w, 82, t, [sub] if sub else [], color, tsize=22, lsize=17)
    for y in (195, 350, 505, 660):
        s.arrow(800, y + 2, 800, y + 18, color='grey')
    s.box(520, 830, 560, 50, 'Base SQLite · rapports · archives du journal', [], 'grey', tsize=20)
    s.save('02-composants')


# 3 ── flux et ports
def flows():
    s = Svg(1600, 980)
    s.box(620, 380, 360, 220, 'Poste Cadence', ['écoute : 8443 / TCP', 'HTTPS'], 'indigo', solid=True, tsize=34, lsize=22)
    left = [('Tablettes, Mac', '8443 HTTPS', 'blue'), ('Bureau (VPN)', '8443 HTTPS', 'blue'), ('« Ping » des applications', '8443 HTTPS', 'teal')]
    for i, (t, p, c) in enumerate(left):
        y = 300 + i * 130
        s.box(50, y, 340, 90, t, [], c, tsize=22)
        s.arrow(396, y + 45, 614, 440 + i * 50, p, c, lx=505, ly=y + (20 if i < 2 else 100))
    s.text(220, 270, 'ENTRANT', 18, C['blue'], 700)
    right = [('Vidéoprojecteurs', 'PJLink · 4352'), ('Écrans Samsung', 'MDC · 1515'), ('Écrans LG', '9761'), ('Multiprises NETIO', 'HTTP · 80'),
             ('Ordinateurs', 'réveil UDP 9 · SSH 22'), ('BrightSign', 'HTTPS 443 · UDP 5000'), ('Lecteurs vidéo Waves', '65079'),
             ('Waves EventPlayer', 'série-IP · 4001'), ('Biamp, Denon', '23'), ('Q-SYS', '1702')]
    s.text(1380, 52, 'SORTANT, RÉSEAU LOCAL', 18, C['orange'], 700)
    for i, (t, p) in enumerate(right):
        y = 70 + i * 86
        s.box(1210, y, 340, 68, t, [p], 'orange', tsize=20, lsize=17)
        s.arrow(986, 400 + i * 20, 1204, y + 34, color='orange')
    s.box(620, 760, 360, 100, 'Messagerie du site', ['SMTP · 25, 587 ou 465'], 'green', tsize=22)
    s.arrow(800, 606, 800, 754, 'facultatif', 'green')
    s.pill(560, 900, 480, 'Rien n\'est ouvert sur internet', 'red', 20)
    s.save('03-flux-reseau')


# 4 ── connexion par code
def login():
    s = Svg(1600, 800)
    s.box(120, 50, 360, 80, 'Tablette', [], 'blue', solid=True, tsize=28)
    s.box(1120, 50, 360, 80, 'Poste Cadence', [], 'indigo', solid=True, tsize=28)
    for x in (300, 1300):
        s.o.append(f'<line x1="{x}" y1="130" x2="{x}" y2="760" stroke="#b9c0dc" stroke-width="3" stroke-dasharray="8 8"/>')
    steps = [
        (True, 'Demande un clavier', 'blue'),
        (False, 'Clavier à usage unique : 6 dispositions mélangées', 'indigo'),
        (True, '6 touches : leur position seulement, jamais les chiffres', 'blue'),
        (False, 'Session ouverte, profil reconnu (cookie sécurisé, 12 h)', 'green'),
    ]
    y = 210
    for right, label, color in steps:
        if right: s.arrow(306, y, 1294, y, label, color, lsize=22)
        else: s.arrow(1294, y, 306, y, label, color, lsize=22)
        y += 105
    s.box(1010, 555, 520, 170, 'Le serveur vérifie', ['retrouve les chiffres d\'après les positions', 'compare au code haché (scrypt)', '5 erreurs : blocage 5, 10, 20… 60 min'], 'violet', tsize=22, lsize=18)
    s.box(70, 620, 460, 105, 'Les chiffres changent de place', ['après chaque touche'], 'orange', tsize=22, lsize=18)
    s.save('04-connexion')


# 5 ── supervision
def supervision():
    s = Svg(1600, 620)
    xs = [40, 350, 660, 970, 1280]
    data = [('Contrôle', ['toutes les 15 s', 'processus, port, page,', 'commande, « ping »'], 'blue'),
            ('Relance de', ['l\'application', '3 fois par heure', 'au plus'], 'violet'),
            ('Redémarrage', ['de l\'appareil seul', '3 fois par jour', 'au plus'], 'orange'),
            ('Alerte', ['bandeau rouge', 'e-mail si le', 'problème dure'], 'red'),
            ('Retour', ['à la normale', 'e-mail de', 'fin d\'alerte'], 'green')]
    for x, (t, l, c) in zip(xs, data):
        s.box(x, 90, 280, 190, t, l, c, tsize=26, lsize=19)
    labels = ['problème', 'ne repart pas', 'toujours en panne', 'réparé']
    for i, lab in enumerate(labels):
        s.arrow(xs[i] + 284, 185, xs[i + 1] - 6, 185, color='grey')
        s.text(xs[i] + 315, 70, lab, 17, DIM, 700)
    s.group(520, 350, 700, 220, 'Redémarrage d\'un appareil : trois moyens, dans l\'ordre', 'orange')
    for i, (t, sub) in enumerate([('1 · Commande', 'ordre de redémarrage'), ('2 · Alimentation', 'éteindre puis rallumer'), ('3 · Prise NETIO', 'couper sa prise')]):
        s.box(545 + i * 225, 410, 205, 130, t, [sub], 'orange', tsize=20, lsize=16)
        if i: s.arrow(545 + i * 225 - 18, 475, 545 + i * 225 - 4, 475, color='orange')
    s.arrow(800, 284, 800, 344, color='orange', dash=True)
    s.save('05-supervision')


# 6 ── journée type
def day():
    s = Svg(1600, 470)
    x0, x1, y = 110, 1490, 240
    def X(h): return x0 + (x1 - x0) * (h - 8) / 16
    s.o.append(f'<line x1="{x0}" y1="{y}" x2="{x1}" y2="{y}" stroke="#c9cee6" stroke-width="10" stroke-linecap="round"/>')
    s.o.append(f'<line x1="{X(9.5)}" y1="{y}" x2="{X(18 + 1/6)}" y2="{y}" stroke="{C["orange"]}" stroke-width="10" stroke-linecap="round"/>')
    s.o.append(f'<line x1="{X(10)}" y1="{y}" x2="{X(18)}" y2="{y}" stroke="{C["green"]}" stroke-width="22" stroke-linecap="round"/>')
    for h in range(8, 25, 2):
        if h in (10, 18): continue
        s.text(X(h), y + 50, f'{h} h', 18, DIM)
    ev = [(9.5, 'Allumage', '9 h 30', 'orange', -1), (10, 'Ouverture', '10 h', 'green', 1), (18, 'Fermeture', '18 h', 'green', -1),
          (18 + 1 / 6, 'Extinction', '18 h 10', 'orange', 1), (23.75, 'Sécurité', '23 h 45', 'red', -1)]
    for h, t, hh, c, side in ev:
        yy = y - 70 if side < 0 else y + 95
        s.o.append(f'<line x1="{X(h)}" y1="{y}" x2="{X(h)}" y2="{yy + (18 if side < 0 else -34)}" stroke="{C[c]}" stroke-width="3"/>')
        s.o.append(f'<circle cx="{X(h)}" cy="{y}" r="11" fill="#ffffff" stroke="{C[c]}" stroke-width="5"/>')
        dx = -70 if (t in ('Allumage', 'Fermeture')) else (70 if t in ('Ouverture', 'Extinction') else -40)
        s.text(X(h) + dx, yy if side < 0 else yy + 10, t, 24, C[c], 700)
        s.text(X(h) + dx, (yy - 28) if side < 0 else yy + 38, hh, 19, DIM)
    s.text(X(14), y - 26, 'ouvert au public', 20, C['green'], 700)
    s.text(800, 60, 'Une journée type (ouverture 10 h – 18 h, marges par défaut)', 26, INK, 700)
    s.text(800, 430, 'Les appareils s\'allument 30 min avant l\'ouverture et s\'éteignent 10 min après la fermeture ; à 23 h 45, tout ce qui reste allumé est éteint.', 19, DIM)
    s.save('06-journee-type')


# 7 ── reprise après coupure
def recovery():
    s = Svg(1600, 560)
    s.box(40, 210, 250, 130, 'Coupure', ['de courant'], 'red', solid=True, tsize=26)
    s.box(350, 210, 270, 130, 'La machine', ['redémarre,', 'le service aussi'], 'indigo', tsize=24, lsize=18)
    s.box(680, 210, 270, 130, 'Quelle heure', ['est-il ?', '(5 s après le lancement)'], 'violet', tsize=24, lsize=17)
    s.arrow(294, 275, 344, 275, color='grey'); s.arrow(624, 275, 674, 275, color='grey')
    outs = [('Pendant les heures d\'ouverture', 'la scène d\'ouverture est rejouée', 'green', 60),
            ('Ouverture du jour manquée', 'elle est rattrapée', 'orange', 215),
            ('Hors horaires, ou journée passée', 'rien n\'est allumé', 'grey', 370)]
    for t, sub, c, y in outs:
        s.box(1080, y, 470, 120, t, [sub], c, tsize=22, lsize=19)
        s.arrow(954, 275, 1074, y + 60, color=c)
    s.text(500, 500, 'L\'état voulu de chaque appareil est en base : rien n\'est perdu.', 20, DIM)
    s.save('07-reprise')


# 8 ── données
def data():
    s = Svg(1600, 640)
    t = [('devices', ['appareils', 'type, zone, adresse,', 'options, présent'], 'orange', 40, 60),
         ('scenes', ['scènes', 'étapes, icône,', 'profil minimal'], 'violet', 430, 60),
         ('users', ['comptes', 'profil, code haché,', 'index de code'], 'blue', 820, 60),
         ('sessions', ['sessions ouvertes', 'jeton, expiration,', 'adresse'], 'blue', 1210, 60),
         ('energy', ['consommation', 'puissance moyenne', 'par tranche de 5 min'], 'green', 40, 340),
         ('sched_log', ['mémoire du planning', 'ce qui a déjà été', 'lancé chaque jour'], 'indigo', 430, 340),
         ('audit', ['journal', 'qui, quoi, quand,', 'hachage chaîné'], 'red', 820, 340),
         ('kv', ['réglages, calendrier,', 'mode, ancre du journal,', 'états du superviseur'], 'grey', 1210, 340)]
    for name, lines, c, x, y in t:
        s.box(x, y, 350, 200, name, lines, c, tsize=30, lsize=19)
    s.arrow(1204, 160, 1176, 160, color='blue')
    s.text(800, 585, 'Fichier unique cadence.db (SQLite, mode WAL)', 22, INK, 700)
    s.arrow(215, 264, 215, 334, 'mesure', 'green', lx=280, ly=306)
    s.arrow(995, 264, 995, 334, 'auteur', 'red', lx=1058, ly=306)
    s.text(800, 618, 'À côté de la base : certificat HTTPS, dossier rapports/ (CSV et PDF), dossier journal/ (archives mensuelles).', 19, DIM)
    s.save('08-donnees')


for f in (overview, components, flows, login, supervision, day, recovery, data):
    f()
print('ok')
