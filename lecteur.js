// Lecteur partagé : un seul contrôleur Spotify et une seule barre, sur toutes les pages
(function () {
    const CLE_DERNIER = 'yemusic_dernier';
    const CLE_LECTURE = 'yemusic_lecture';
    const URI_PAR_DEFAUT = 'spotify:album:1MzE8KeSTNbs3iNosDI7d3';
    const $ = (id) => document.getElementById(id);

    let controller = null;
    let uriDepart = null;
    let barreLiee = false;
    const etat = {
        file: [], courant: -1, aleatoire: false, repetition: 'off',
        position: 0, fini: false, dernierLancement: 0, historique: []
    };

    function lire(cle) { try { return JSON.parse(localStorage.getItem(cle)); } catch (e) { return null; } }
    function ecrire(cle, valeur) { try { localStorage.setItem(cle, JSON.stringify(valeur)); } catch (e) {} }
    function format(ms) {
        const s = Math.floor(ms / 1000);
        return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    }

    function majBoutonPlay(enPause) {
        const b = $('lp-play');
        if (!b || !window.YEIcones) return;
        const etatIcone = enPause ? 'play' : 'pause';
        if (b.dataset.etat === etatIcone) return;
        b.dataset.etat = etatIcone;
        b.innerHTML = window.YEIcones[etatIcone];
    }

    function afficherInfo(info) {
        if (!info) return;
        if ($('lp-titre')) $('lp-titre').textContent = info.titre || 'Choisis un titre';
        const artiste = document.querySelector('.lp-artiste');
        if (artiste) artiste.textContent = info.artiste || 'YEMusic';
        if ($('lp-pochette') && info.pochette) $('lp-pochette').src = info.pochette;
    }

    function marquerActif() {
        etat.file.forEach((li, i) => li.classList.toggle('active', i === etat.courant));
    }

    function lancer(i, sansHistorique) {
        const li = etat.file[i];
        if (!li || !controller) return;
        etat.courant = i;
        etat.fini = false;
        etat.position = 0;
        etat.dernierLancement = Date.now();
        if (!sansHistorique) etat.historique.push(i);
        controller.loadUri('spotify:track:' + li.dataset.id);
        controller.play();
        const info = {
            id: li.dataset.id,
            titre: li.querySelector('.titre') ? li.querySelector('.titre').textContent : '',
            artiste: li.dataset.artiste || '',
            pochette: li.dataset.pochette || ''
        };
        ecrire(CLE_LECTURE, info);
        ecrire(CLE_DERNIER, Object.assign({}, info, {
            album: li.dataset.album || '',
            lien: location.pathname.split('/').pop() + location.search
        }));
        afficherInfo(info);
        marquerActif();
    }

    function auHasard() {
        if (etat.file.length === 1) return 0;
        let i;
        do { i = Math.floor(Math.random() * etat.file.length); } while (i === etat.courant);
        return i;
    }

    function suivant() {
        if (!etat.file.length) return;
        if (etat.repetition === 'un' && etat.courant !== -1) return lancer(etat.courant, true);
        if (etat.aleatoire) return lancer(auHasard());
        if (etat.courant < etat.file.length - 1) return lancer(etat.courant + 1);
        if (etat.repetition === 'tout') lancer(0);
    }

    function precedent() {
        if (etat.courant === -1 || !controller) return;
        if (etat.position > 3000) { controller.seek(0); return; }
        if (etat.aleatoire && etat.historique.length > 1) {
            etat.historique.pop();
            lancer(etat.historique[etat.historique.length - 1], true);
        } else if (etat.courant > 0) {
            lancer(etat.courant - 1);
        }
    }

    function surMiseAJour(e) {
        const { position, duration, isPaused } = e.data;
        majBoutonPlay(isPaused);
        if (Date.now() - etat.dernierLancement < 2000) return;
        etat.position = position;
        if (duration) {
            if ($('lp-barre')) { $('lp-barre').max = duration; $('lp-barre').value = position; }
            if ($('lp-pos')) $('lp-pos').textContent = format(position);
            if ($('lp-dur')) $('lp-dur').textContent = format(duration);
            if (!etat.fini && etat.courant !== -1 && position >= duration - 1000) {
                etat.fini = true;
                suivant();
            }
        }
    }

    // boutons de la barre : liés une seule fois, la barre ne change jamais de page
    function lierBarre() {
        if (barreLiee || !$('lp-play')) return;
        barreLiee = true;
        $('lp-play').addEventListener('click', () => {
            if (!controller) return;
            // rien de choisi sur cette page : on reprend le titre en cours,
            // ou on lance le premier titre de la liste si elle existe
            if (etat.courant === -1 && etat.file.length) {
                lancer(etat.aleatoire ? auHasard() : 0);
            } else {
                controller.togglePlay();
            }
        });
        $('lp-next').addEventListener('click', suivant);
        $('lp-prev').addEventListener('click', precedent);
        $('lp-shuffle').addEventListener('click', () => {
            etat.aleatoire = !etat.aleatoire;
            $('lp-shuffle').classList.toggle('actif', etat.aleatoire);
            $('lp-shuffle').setAttribute('aria-pressed', etat.aleatoire);
        });
        const libelles = { off: 'Répétition désactivée', tout: 'Répéter toute la liste', un: 'Répéter un titre' };
        const ordre = ['off', 'tout', 'un'];
        $('lp-repeat').addEventListener('click', () => {
            etat.repetition = ordre[(ordre.indexOf(etat.repetition) + 1) % ordre.length];
            $('lp-repeat').classList.toggle('actif', etat.repetition !== 'off');
            $('lp-repeat').setAttribute('aria-label', libelles[etat.repetition]);
        });
        $('lp-barre').addEventListener('input', (e) => {
            if (controller) controller.seek(e.target.value / 1000);
        });
    }

    // liste de titres d'une page : cliquables et reliés à la barre
    function attacher(ol) {
        etat.file = Array.from(ol.children).filter((li) => li.dataset.id);
        etat.file.forEach((li) => {
            li.classList.add('cliquable');
            if (!li.dataset.lie) {
                li.dataset.lie = '1';
                li.addEventListener('click', () => lancer(etat.file.indexOf(li)));
            }
        });
        const dernier = lire(CLE_DERNIER);
        etat.file.forEach((li) => li.classList.toggle('dernier', !!dernier && li.dataset.id === dernier.id));
        const actuel = lire(CLE_LECTURE);
        etat.courant = actuel ? etat.file.findIndex((li) => li.dataset.id === actuel.id) : -1;
        marquerActif();
    }

    // appelée par chaque page qui a une liste de titres
    window.initLecteur = function (ol, uri) {
        if (!uriDepart && uri) uriDepart = uri;
        if (ol) attacher(ol);
        lierBarre();
        afficherInfo(lire(CLE_LECTURE));
    };

    // cadre Spotify : créé une seule fois, en dehors de la page
    if (!$('spotify-partage')) {
        const pied = document.createElement('footer');
        pied.className = 'footer-lecteur';
        const cadre = document.createElement('div');
        cadre.id = 'spotify-partage';
        pied.append(cadre);
        document.body.append(pied);
    }

    window.onSpotifyIframeApiReady = (IFrameAPI) => {
        if (controller || !$('spotify-partage')) return;
        const actuel = lire(CLE_LECTURE);
        const uri = actuel && actuel.id ? 'spotify:track:' + actuel.id : (uriDepart || URI_PAR_DEFAUT);
        IFrameAPI.createController($('spotify-partage'), { uri: uri, width: 300, height: 80 }, (c) => {
            controller = c;
            c.addListener('playback_update', surMiseAJour);
        });
    };

    // l'API Spotify n'est chargée qu'une fois
    if (!document.querySelector('script[src*="iframe-api"]')) {
        const s = document.createElement('script');
        s.src = 'https://open.spotify.com/embed/iframe-api/v1';
        s.async = true;
        document.body.append(s);
    }

    lierBarre();
    afficherInfo(lire(CLE_LECTURE));
})();
