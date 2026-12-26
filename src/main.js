import {
  redirectToSpotifyAuth,
  getAccessToken,
  logout as logoutSpotify,
  getStoredSpotifyRefreshToken,
  getValidAccessToken,
  extractPlaylistId,
  fetchSpotifyPlaylist,
  enrichTracksMetadata,
  enrichTracksWithAudioFeatures
} from './utils/spotify.js';

import { getCamelot, parseCamelot } from './utils/camelot.js';
import {
  camelot as sortByCamelotSorter,
  bpm as sortByBPMSorter,
  energy as sortByEnergySorter,
  position as sortByPositionSorter
} from './utils/sorters.js';

import {
  applySmartSort,
  getSmartSortOptions
} from './utils/smart-sort.js';

import {
  createComparisonVisualization
} from './utils/visualization.js';

import defaultConfig from './data/config.json';
import defaultPlaylistsData from './data/playlists-data.json';
import { exportStudioSiteZIP } from './utils/exporter.js';
import {
  getAuthorizedSession,
  isSupabaseConfigured,
  signInWithGoogle,
  signOutStudio,
  supabase
} from './utils/supabase.js';
import {
  archivePlaylist,
  createPublicRelease,
  loadStudioPlaylists,
  savePlaylistDescription,
  savePlaylistOrder,
  saveTrackComment,
  saveTracksMetadata,
  saveTracksOrder,
  setPlaylistAutoSync,
  syncSpotifyPlaylist
} from './utils/studio-data.js';

// Variables d'état global
let playlists = {};
let activePlaylistSlug = '';
let currentPlayingTrack = null;
let isPlaying = false;
let audio = null;
let playlistTracks = [];
let currentViewMode = localStorage.getItem('melomanie_track_view_mode') || 'grid';

// DOM Cache - Écrans
const loginScreen = document.getElementById('login-screen');
const appScreen = document.getElementById('app-screen');
const googleLoginBtn = document.getElementById('google-login-btn');
const spotifyConnectBtn = document.getElementById('spotify-connect-btn');
const allowLocalFallback = import.meta.env.VITE_STUDIO_LOCAL_FALLBACK === 'true';

// DOM Cache - Contôles Playlist & Navbar
const playlistSelect = document.getElementById('playlist-select');
const playlistName = document.getElementById('playlist-name');
const playlistDescription = document.getElementById('playlist-description');
const playlistDescriptionContainer = document.getElementById('playlist-description-container');
const playlistSpotifyLink = document.getElementById('playlist-spotify-link');
const playlistEditionTag = document.getElementById('playlist-edition-tag');
const tracksGrid = document.getElementById('tracks-grid');
const loadingOrEmpty = document.getElementById('loading-or-empty');

const playlistInput = document.getElementById('playlist-input');
const importBtn = document.getElementById('import-btn');
const logoutBtn = document.getElementById('logout-btn');
const exportJsonBtn = document.getElementById('export-json-btn');
const clearDataBtn = document.getElementById('clear-data-btn');
const themeToggleBtn = document.getElementById('theme-toggle-btn');

// DOM Cache - Lecteur Audio Global
const globalPlayer = document.getElementById('global-player');
const playerArt = document.getElementById('player-art');
const playerTitle = document.getElementById('player-title');
const playerArtist = document.getElementById('player-artist');
const playerPlayBtn = document.getElementById('player-play-btn');
const playerPlayIcon = document.getElementById('player-play-icon');
const playerPrevBtn = document.getElementById('player-prev-btn');
const playerNextBtn = document.getElementById('player-next-btn');
const playerSpotifyLinkIcon = document.getElementById('player-spotify-link');
const progressBarBg = document.getElementById('progress-bar-bg');
const progressBarFill = document.getElementById('progress-bar-fill');
const timeCurrent = document.getElementById('time-current');
const timeDuration = document.getElementById('time-duration');
const volumeSlider = document.getElementById('volume-slider');
const volumeFill = document.getElementById('volume-fill');

let currentVolume = 0.8;

// Initialisation du Thème (Clair / Sombre)
function setupTheme() {
  // Le script inline de index.html a déjà posé le thème avant le rendu
  // (préférence enregistrée, sinon préférence système). On se contente de
  // synchroniser les pictos, puis de basculer au clic.
  applyTheme(document.documentElement.getAttribute('data-theme') || 'light');

  if (themeToggleBtn) {
    themeToggleBtn.onclick = () => {
      const currentTheme = document.documentElement.getAttribute('data-theme') || 'light';
      const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
      applyTheme(newTheme);
      localStorage.setItem('melomanie_theme', newTheme);
    };
  }
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  
  if (themeToggleBtn) {
    const sunIcon = themeToggleBtn.querySelector('.theme-icon-sun');
    const moonIcon = themeToggleBtn.querySelector('.theme-icon-moon');
    if (sunIcon && moonIcon) {
      if (theme === 'light') {
        sunIcon.classList.add('hidden');
        moonIcon.classList.remove('hidden');
      } else {
        sunIcon.classList.remove('hidden');
        moonIcon.classList.add('hidden');
      }
    }
  }
}

// Affiche une modale de notification permanente personnalisée
function showNotificationModal({ title, message, showPreviewBtn = false }) {
  const modal = document.getElementById('notification-modal');
  const titleEl = document.getElementById('notification-title');
  const messageEl = document.getElementById('notification-message');
  const previewBtn = document.getElementById('notification-preview-btn');
  const confirmBtn = document.getElementById('confirm-notification-btn');
  const closeBtn = document.getElementById('close-notification-modal');

  if (!modal) return;

  if (titleEl) titleEl.textContent = title || 'Notification';
  if (messageEl) messageEl.innerHTML = message || '';

  if (previewBtn) {
    if (showPreviewBtn) {
      previewBtn.classList.remove('hidden');
    } else {
      previewBtn.classList.add('hidden');
    }
  }

  modal.classList.remove('hidden');

  const closeModal = () => {
    modal.classList.add('hidden');
  };

  if (confirmBtn) confirmBtn.onclick = closeModal;
  if (closeBtn) closeBtn.onclick = closeModal;
  modal.onclick = (e) => {
    if (e.target === modal) closeModal();
  };
}

// Initialisation de l'application
async function init() {
  setupTheme();

  // Le callback Spotify est distinct de l'authentification Google du Studio.
  const urlParams = new URLSearchParams(window.location.search);
  const code = urlParams.get('code');
  const isSpotifyCallback = Boolean(
    code && window.localStorage.getItem('spotify_code_verifier')
  );

  if (isSpotifyCallback) {
    try {
      showGlobalLoading(true, "Authentification avec Spotify...");
      await getAccessToken(code);
      if (isSupabaseConfigured) {
        await persistSpotifyConnection().catch(error => {
          console.warn('Stockage serveur Spotify indisponible :', error);
        });
      }
      window.history.replaceState({}, document.title, window.location.pathname);
    } catch (e) {
      console.error(e);
      showNotificationModal({
        title: 'Connexion Spotify impossible',
        message: 'La connexion Spotify a échoué. Réessayez depuis le Studio.',
        showPreviewBtn: false
      });
    } finally {
      showGlobalLoading(false);
    }
  }

  if (!isSupabaseConfigured && allowLocalFallback) {
    showLoginScreen(false);
    await setupApp();
    return;
  }

  if (!isSupabaseConfigured) {
    showLoginScreen(true, 'Configuration Supabase manquante.');
    return;
  }

  try {
    const auth = await getAuthorizedSession();
    if (auth.authorized) {
      showLoginScreen(false);
      await setupApp();
    } else {
      showLoginScreen(
        true,
        auth.reason === 'not_curator'
          ? 'Ce compte Google n’est pas autorisé à accéder au Studio.'
          : ''
      );
    }
  } catch (error) {
    console.error('Initialisation du Studio :', error);
    showLoginScreen(true, 'Impossible de vérifier votre accès au Studio.');
  }
}

async function persistSpotifyConnection() {
  const refreshToken = getStoredSpotifyRefreshToken();
  if (!refreshToken || !supabase) return;
  const {
    data: { session }
  } = await supabase.auth.getSession();
  if (!session) return;

  const response = await fetch('/api/spotify/connection', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`
    },
    body: JSON.stringify({
      refreshToken,
      scopes: ['playlist-read-private', 'playlist-read-collaborative']
    })
  });
  if (!response.ok) throw new Error('SPOTIFY_CONNECTION_PERSIST_FAILED');
}

// Affiche ou masque l'écran de connexion
function showLoginScreen(show, message = '') {
  if (show) {
    loginScreen.classList.remove('hidden');
    appScreen.classList.add('hidden');
    const footer = loginScreen.querySelector('.login-footer p');
    if (message && footer) footer.textContent = message;
    if (googleLoginBtn) {
      googleLoginBtn.disabled = !isSupabaseConfigured;
      googleLoginBtn.onclick = () => signInWithGoogle().catch(error => {
        console.error('Connexion Google :', error);
      });
    }
  } else {
    loginScreen.classList.add('hidden');
    appScreen.classList.remove('hidden');
  }
}

// Configure l'application une fois connecté
async function setupApp() {
  await loadPlaylistsData();

  // Clic sur le logo de l'en-tête pour ouvrir le catalogue global
  const logoLink = document.getElementById('logo-link');
  if (logoLink) {
    logoLink.onclick = (e) => {
      e.preventDefault();
      showCatalogView();
    };
  }

  // Événements d'importation & ré-importation
  importBtn.onclick = () => handleImport();
  playlistInput.onkeydown = (e) => {
    if (e.key === 'Enter') handleImport();
  };
  const reimportBtn = document.getElementById('reimport-playlist-btn');
  if (reimportBtn) {
    reimportBtn.onclick = () => handleReimport();
  }
  const autoSyncBtn = document.getElementById('auto-sync-playlist-btn');
  if (autoSyncBtn) {
    autoSyncBtn.onclick = () => toggleActivePlaylistAutoSync();
    autoSyncBtn.classList.toggle('hidden', !isSupabaseConfigured);
  }
  const enrichAudioBtn = document.getElementById('enrich-audio-btn');
  if (enrichAudioBtn) {
    enrichAudioBtn.onclick = () => enrichActivePlaylistAudioInteractive();
  }
  const backfillAllAudioBtn = document.getElementById('backfill-all-audio-btn');
  if (backfillAllAudioBtn) {
    backfillAllAudioBtn.onclick = () => backfillAllPlaylistsAudioInteractive();
  }
  if (spotifyConnectBtn) {
    spotifyConnectBtn.onclick = () => redirectToSpotifyAuth();
    updateSpotifyConnectionButton();
  }
  const importV1Btn = document.getElementById('import-v1-catalog-btn');
  if (importV1Btn) {
    importV1Btn.onclick = () => importV1Catalogue();
    importV1Btn.classList.toggle(
      'hidden',
      !isSupabaseConfigured || Object.keys(playlists).length > 0
    );
  }

  // Événement déconnexion
  logoutBtn.onclick = async () => {
    if (isPlaying) pauseTrack();
    logoutSpotify();
    await signOutStudio();
    showLoginScreen(true);
  };

  // Événements d'export & d'effacement
  const exportSiteBtn = document.getElementById('export-site-btn');
  if (exportSiteBtn) {
    exportSiteBtn.onclick = async () => {
      try {
        exportSiteBtn.disabled = true;
        if (isSupabaseConfigured) {
          await enrichAndPersistAllTrackMetadata();
          const release = await createPublicRelease();
          const {
            data: { session }
          } = await supabase.auth.getSession();
          const publishResponse = await fetch('/api/publish', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${session.access_token}`
            },
            body: JSON.stringify({ releaseId: release.id })
          });
          const publishResult = await publishResponse.json();
          if (!publishResponse.ok) {
            throw new Error(publishResult.error || 'PUBLISH_FAILED');
          }
          showNotificationModal({
            title: 'Publication lancée',
            message: `La release <strong>${release.id}</strong> est en cours de déploiement. La version publique actuelle reste disponible.`,
            showPreviewBtn: false
          });
          waitForPublication(release.id, session.access_token);
          return;
        }

        const res = await fetch('/api/export-site', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(playlists)
        });
        const data = await res.json();
        if (data.success) {
          showNotificationModal({
            title: '✨ Site Statique Généré',
            message: `Le site statique a été généré avec succès dans le répertoire <strong>site/</strong> (${data.count} playlist(s) traitée(s)).<br><br>Vous pouvez prévisualiser le résultat localement en cliquant sur <strong>Voir le site</strong> ci-dessous ou exécuter <code>git push</code> pour le publier sur Vercel (lacurio.site).`,
            showPreviewBtn: true
          });
        } else {
          exportStudioSiteZIP(playlists);
        }
      } catch (e) {
        console.error('Publication du site :', e);
        if (isSupabaseConfigured) {
          showNotificationModal({
            title: 'Publication impossible',
            message: `La publication n’a pas démarré. Code : <strong>${escapeHTML(e.message || 'PUBLISH_FAILED')}</strong>. Aucun site public n’a été modifié.`,
            showPreviewBtn: false
          });
        } else {
          exportStudioSiteZIP(playlists);
        }
      } finally {
        exportSiteBtn.disabled = false;
      }
    };
  }
  if (exportJsonBtn) exportJsonBtn.onclick = () => exportPlaylistsToJSON();
  if (clearDataBtn) clearDataBtn.onclick = () => clearAllPlaylists();

  // Événement de changement de playlist
  playlistSelect.onchange = (e) => {
    const val = e.target.value;
    if (val === 'all') {
      showCatalogView();
    } else {
      switchPlaylist(val);
    }
  };

  // Lecteur audio
  setupPlayerEvents();

  // Remplir le sélecteur
  populatePlaylistSelector();

  // Éditeur de description & réorganisation
  setupDescriptionEditor();
  setupReorderModal();
  setupViewModeToggle();
  
  // Configuration des boutons de tri
  setupSortToolbar();

  // Charger la playlist active
  if (activePlaylistSlug) {
    loadPlaylist(activePlaylistSlug);
  } else {
    showEmptyState(true);
  }
}

async function importV1Catalogue() {
  const button = document.getElementById('import-v1-catalog-btn');
  if (!button || !supabase) return;
  button.disabled = true;
  button.textContent = 'Import en cours…';

  try {
    const {
      data: { session }
    } = await supabase.auth.getSession();
    if (!session) throw new Error('AUTH_REQUIRED');

    const response = await fetch('/api/import-v1', {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.access_token}` }
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'IMPORT_FAILED');

    playlists = await loadStudioPlaylists();
    initActivePlaylistSlug();
    populatePlaylistSelector();
    button.classList.add('hidden');
    if (activePlaylistSlug) loadPlaylist(activePlaylistSlug);
    showNotificationModal({
      title: 'Catalogue v1 importé',
      message: `${result.playlistCount} playlists, ${result.trackCount} titres et ${result.commentCount} commentaires ont été migrés.`,
      showPreviewBtn: false
    });
  } catch (error) {
    console.error('Import initial v1 :', error);
    button.disabled = false;
    button.textContent = 'Réessayer l’import v1';
    showNotificationModal({
      title: 'Import impossible',
      message: `Le catalogue n’a pas été importé (${escapeHTML(error.message)}).`,
      showPreviewBtn: false
    });
  }
}

async function waitForPublication(releaseId, accessToken) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    await new Promise(resolve => window.setTimeout(resolve, 5000));
    try {
      const response = await fetch(
        `/api/publish-status?releaseId=${encodeURIComponent(releaseId)}`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (!response.ok) continue;
      const result = await response.json();
      if (result.status === 'live') {
        showNotificationModal({
          title: 'Site publié',
          message: 'La nouvelle release est en ligne. La publication a été confirmée par Vercel.',
          showPreviewBtn: false
        });
        return;
      }
      if (result.status === 'failed') {
        showNotificationModal({
          title: 'Publication échouée',
          message: `La version publique précédente est conservée. Code : <strong>${escapeHTML(result.error_code || 'PUBLISH_FAILED')}</strong>.`,
          showPreviewBtn: false
        });
        return;
      }
    } catch (error) {
      console.warn('Suivi de publication :', error);
    }
  }

  showNotificationModal({
    title: 'Publication toujours en cours',
    message: 'Le déploiement prend plus de temps que prévu. Son état pourra être vérifié plus tard sans relancer une nouvelle release.',
    showPreviewBtn: false
  });
}

// Charge les playlists depuis LocalStorage ou le fichier JSON par défaut
async function loadPlaylistsData() {
  if (isSupabaseConfigured) {
    playlists = await loadStudioPlaylists();
    initActivePlaylistSlug();
    return;
  }

  const localData = window.localStorage.getItem('melomanie_playlists');
  
  if (localData) {
    try {
      playlists = JSON.parse(localData);
    } catch (e) {
      console.error("Échec de la lecture de melomanie_playlists dans localStorage, réinitialisation.");
      playlists = {};
    }
  }

  // Si playlists est vide ou si aucune playlist valide n'est présente, charger les données par défaut
  if (!playlists || Object.keys(playlists).length === 0) {
    playlists = defaultPlaylistsData;
  } else {
    // S'assurer que la saison par défaut dispose toujours de ses morceaux
    Object.keys(defaultPlaylistsData).forEach(slug => {
      if (!playlists[slug] || !playlists[slug].tracks || playlists[slug].tracks.length === 0) {
        playlists[slug] = defaultPlaylistsData[slug];
      }
    });
  }

  initActivePlaylistSlug();
}
// Helper pour récupérer les slugs triés par ordre personnalisé
function getSortedPlaylistSlugs(playlistsData = playlists) {
  const slugs = Object.keys(playlistsData);
  return slugs.sort((a, b) => {
    const orderA = typeof playlistsData[a].order === 'number' ? playlistsData[a].order : 999;
    const orderB = typeof playlistsData[b].order === 'number' ? playlistsData[b].order : 999;
    return orderA - orderB;
  });
}

// Définir la playlist active par défaut
function initActivePlaylistSlug() {
  const slugs = getSortedPlaylistSlugs(playlists);
  if (slugs.length > 0) {
    activePlaylistSlug = window.localStorage.getItem('melomanie_active_slug') || slugs[0];
    if (!playlists[activePlaylistSlug] || !playlists[activePlaylistSlug].tracks || playlists[activePlaylistSlug].tracks.length === 0) {
      activePlaylistSlug = slugs[0];
    }
  } else {
    activePlaylistSlug = '';
  }
}

// Sauvegarde l'état actuel dans le LocalStorage
function savePlaylistsData() {
  if (!isSupabaseConfigured) {
    window.localStorage.setItem('melomanie_playlists', JSON.stringify(playlists));
  }
  if (activePlaylistSlug) {
    window.localStorage.setItem('melomanie_active_slug', activePlaylistSlug);
  } else {
    window.localStorage.removeItem('melomanie_active_slug');
  }
}

// Remplit le sélecteur de playlists dans l'en-tête selon l'ordre trié
function populatePlaylistSelector() {
  playlistSelect.innerHTML = '';
  const sortedSlugs = getSortedPlaylistSlugs(playlists);

  if (sortedSlugs.length === 0) {
    playlistSelect.closest('.playlist-selector-wrapper').classList.add('hidden');
    return;
  }

  playlistSelect.closest('.playlist-selector-wrapper').classList.remove('hidden');
  
  // Option "Toutes les playlists"
  const allOption = document.createElement('option');
  allOption.value = 'all';
  allOption.textContent = '📚 Toutes les playlists';
  playlistSelect.appendChild(allOption);

  sortedSlugs.forEach(slug => {
    const option = document.createElement('option');
    option.value = slug;
    option.textContent = playlists[slug].name;
    playlistSelect.appendChild(option);
  });

  const catalogView = document.getElementById('catalog-view');
  const isCatalogVisible = catalogView && !catalogView.classList.contains('hidden');
  if (isCatalogVisible) {
    playlistSelect.value = 'all';
  } else {
    playlistSelect.value = activePlaylistSlug || (sortedSlugs.length > 0 ? sortedSlugs[0] : 'all');
  }
}

// Permet d'importer une nouvelle playlist Spotify
// Récupère un jeton valide au moment de l'appel. Les jetons Spotify durent
// une heure : celui obtenu au chargement de la page est périmé dès la
// deuxième heure de session. getValidAccessToken() le rafraîchit au besoin.
async function updateSpotifyConnectionButton() {
  if (!spotifyConnectBtn) return;
  const token = await getValidAccessToken();
  const label = spotifyConnectBtn.querySelector('.pill-label');
  spotifyConnectBtn.classList.toggle('highlight', Boolean(token));
  if (label) label.textContent = token ? 'Spotify connecté' : 'Connecter Spotify';
}

async function requireSpotifyToken() {
  const token = await getValidAccessToken();
  if (!token) {
    showNotificationModal({
      title: 'Spotify doit être connecté',
      message: 'Connectez Spotify depuis la barre d’actions pour importer ou actualiser une playlist.',
      showPreviewBtn: false
    });
  }
  await updateSpotifyConnectionButton();
  return token;
}

async function handleImport() {
  const inputValue = playlistInput.value.trim();
  if (!inputValue) {
    alert("Veuillez entrer une URL ou un ID de playlist Spotify.");
    return;
  }

  const playlistId = extractPlaylistId(inputValue);
  if (!playlistId) {
    alert("URL ou ID de playlist Spotify invalide.");
    return;
  }

  const loader = importBtn.querySelector('.btn-loader');
  const btnText = importBtn.querySelector('span');

  try {
    // Activer l'état de chargement sur le bouton
    importBtn.disabled = true;
    loader.classList.remove('hidden');
    btnText.textContent = 'Import...';

    const token = await requireSpotifyToken();
    if (!token) return;

    const authToken = await getStudioAccessToken();
    const playlistData = await fetchSpotifyPlaylist(playlistId, token, { authToken });

    // Add Camelot code to each track if key/mode are available
    playlistData.tracks.forEach(track => {
      if (!track.camelot && typeof track.key === 'number' && typeof track.mode === 'number') {
        track.camelot = getCamelot(track.key, track.mode);
      }
    });

    // Générer un slug unique
    let slug = slugify(playlistData.name);

    // Le mode local conserve le comportement v1. En mode hébergé, la fonction
    // SQL transactionnelle préserve les commentaires et marque les retraits.
    if (!isSupabaseConfigured && playlists[slug]) {
      const commentMap = new Map();
      playlists[slug].tracks.forEach(track => {
        if (track.comment) {
          commentMap.set(track.id, track.comment);
        }
      });

      playlistData.tracks.forEach(track => {
        if (commentMap.has(track.id)) {
          track.comment = commentMap.get(track.id);
        }
      });
    }

    if (isSupabaseConfigured) {
      const saved = await syncSpotifyPlaylist(playlistData, slug);
      slug = saved.slug;
      playlists = await loadStudioPlaylists();
    } else {
      playlists[slug] = playlistData;
    }
    activePlaylistSlug = slug;

    // Enregistrer
    savePlaylistsData();
    
    // Mettre à jour l'interface
    populatePlaylistSelector();
    loadPlaylist(slug);
    
    playlistInput.value = '';
    showNotificationModal({
      title: '🎉 Playlist Importée',
      message: `La playlist <strong>"${playlistData.name}"</strong> a été importée avec succès !`,
      showPreviewBtn: false
    });
  } catch (e) {
    console.error(e);
    showNotificationModal({
      title: '❌ Erreur d\'importation',
      message: e.message || "Une erreur est survenue lors de l'importation.",
      showPreviewBtn: false
    });
  } finally {
    importBtn.disabled = false;
    loader.classList.add('hidden');
    btnText.textContent = 'Importer';
  }
}

// Permet de ré-importer la playlist active tout en conservant scrupuleusement les commentaires
async function handleReimport() {
  if (!activePlaylistSlug || !playlists[activePlaylistSlug]) {
    showNotificationModal({
      title: '⚠️ Attention',
      message: "Aucune playlist sélectionnée à ré-importer.",
      showPreviewBtn: false
    });
    return;
  }

  const currentPlaylist = playlists[activePlaylistSlug];
  const playlistId = currentPlaylist.id || extractPlaylistId(currentPlaylist.spotifyUrl);

  if (!playlistId) {
    showNotificationModal({
      title: '⚠️ Attention',
      message: "Impossible de trouver l'ID Spotify de cette playlist.",
      showPreviewBtn: false
    });
    return;
  }

  const reimportBtn = document.getElementById('reimport-playlist-btn');
  const loader = reimportBtn ? reimportBtn.querySelector('.btn-loader') : null;
  const icon = reimportBtn ? reimportBtn.querySelector('.reimport-icon') : null;
  const label = reimportBtn ? reimportBtn.querySelector('.reimport-btn-label') : null;

  try {
    if (reimportBtn) {
      reimportBtn.disabled = true;
      if (loader) loader.classList.remove('hidden');
      if (icon) icon.classList.add('hidden');
      if (label) label.textContent = 'Ré-import...';
    }

    const activeToken = await requireSpotifyToken();
    if (!activeToken) return;

    const authToken = await getStudioAccessToken();
    const playlistData = await fetchSpotifyPlaylist(playlistId, activeToken, { authToken });
    const slug = activePlaylistSlug;

    // Add Camelot code to each track if key/mode are available
    playlistData.tracks.forEach(track => {
      if (!track.camelot && typeof track.key === 'number' && typeof track.mode === 'number') {
        track.camelot = getCamelot(track.key, track.mode);
      }
    });

    // Fusionner les commentaires existants (association par ID et fallback par Titre-Artiste)
    const commentMap = new Map();
    if (Array.isArray(currentPlaylist.tracks)) {
      currentPlaylist.tracks.forEach(track => {
        if (track.comment) {
          if (track.id) commentMap.set(track.id, track.comment);
          const altKey = `${(track.title || '').toLowerCase().trim()}-${(track.artist || '').toLowerCase().trim()}`;
          commentMap.set(altKey, track.comment);
        }
      });
    }

    playlistData.tracks.forEach(track => {
      if (commentMap.has(track.id)) {
        track.comment = commentMap.get(track.id);
      } else {
        const altKey = `${(track.title || '').toLowerCase().trim()}-${(track.artist || '').toLowerCase().trim()}`;
        if (commentMap.has(altKey)) {
          track.comment = commentMap.get(altKey);
        }
      }
    });

    // Conserver l'ordre et la description si elle avait été personnalisée
    playlistData.order = typeof currentPlaylist.order === 'number' ? currentPlaylist.order : 999;
    if (!playlistData.description && currentPlaylist.description) {
      playlistData.description = currentPlaylist.description;
    }

    if (isSupabaseConfigured) {
      await syncSpotifyPlaylist(playlistData, slug);
      playlists = await loadStudioPlaylists();
    } else {
      playlists[slug] = playlistData;
    }
    savePlaylistsData();

    // La génération locale v1 reste disponible uniquement en fallback local.
    if (!isSupabaseConfigured) {
      try {
        await fetch('/api/export-site', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(playlists)
        });
      } catch (exportErr) {
        console.warn("Régénération du site statique :", exportErr);
      }
    }

    populatePlaylistSelector();
    loadPlaylist(slug);

    showNotificationModal({
      title: '✨ Playlist Ré-importée',
      message: `La playlist <strong>"${playlistData.name}"</strong> a été ré-importée avec succès ! Tous vos commentaires ont été conservés.`,
      showPreviewBtn: true
    });
  } catch (e) {
    console.error("Erreur lors de la ré-importation :", e);
    showNotificationModal({
      title: '❌ Erreur de ré-importation',
      message: e.message || "Une erreur est survenue lors de la ré-importation.",
      showPreviewBtn: false
    });
  } finally {
    if (reimportBtn) {
      reimportBtn.disabled = false;
      if (loader) loader.classList.add('hidden');
      if (icon) icon.classList.remove('hidden');
      if (label) label.textContent = 'Ré-importer';
    }
  }
}

// Change la playlist active
function switchPlaylist(slug) {
  if (isPlaying) {
    pauseTrack();
  }
  const singleView = document.getElementById('single-playlist-view');
  const catalogView = document.getElementById('catalog-view');
  if (singleView && catalogView) {
    catalogView.classList.add('hidden');
    singleView.classList.remove('hidden');
  }
  activePlaylistSlug = slug;
  savePlaylistsData();
  loadPlaylist(slug);
}

// Charge et affiche les morceaux d'une playlist
function loadPlaylist(slug) {
  const data = playlists[slug];
  if (!data) {
    showEmptyState(true);
    return;
  }

  showEmptyState(false);
  playlistTracks = data.tracks || [];
  playlistTracks.forEach((track, idx) => {
    if (typeof track.position !== 'number' || !Number.isFinite(track.position)) {
      track.position = idx;
    }
  });
  currentSort = 'position';
  sortAscending = true;
  updateSortToolbarUI();

  // Mettre à jour l'en-tête
  playlistName.textContent = data.name;
  renderPlaylistDescription();
  playlistSpotifyLink.href = data.spotifyUrl;
  if (playlistEditionTag) playlistEditionTag.textContent = data.name;

  const trackCountLabel = document.getElementById('track-count-label');
  if (trackCountLabel) {
    const count = playlistTracks.length;
    trackCountLabel.textContent = `${count} morceau${count > 1 ? 'x' : ''}`;
  }
  renderAutoSyncState(data);

  // Si on lit un morceau qui ne fait pas partie de cette playlist, on cache le lecteur
  if (currentPlayingTrack && !playlistTracks.some(t => t.id === currentPlayingTrack.id)) {
    hideGlobalPlayer();
  }

  // Rendre les cartes de morceaux
  renderTracks(playlistTracks);
  void enrichActivePlaylistTrackMetadata(slug);
}

const inFlightMetadataEnrichment = new Set();

async function getStudioAccessToken() {
  if (!isSupabaseConfigured || !supabase) return null;
  const {
    data: { session }
  } = await supabase.auth.getSession();
  return session?.access_token || null;
}

async function enrichActivePlaylistTrackMetadata(slug) {
  if (slug !== activePlaylistSlug || inFlightMetadataEnrichment.has(slug)) return;
  const playlist = playlists[slug];
  const tracks = playlist?.tracks;
  if (!Array.isArray(tracks) || tracks.length === 0) return;

  inFlightMetadataEnrichment.add(slug);
  let changed = false;

  try {
    const token = await getValidAccessToken();
    if (token) {
      try {
        const yearLabelChanged = await enrichTracksMetadata(tracks, token);
        if (yearLabelChanged) changed = true;
      } catch (err) {
        console.warn('Enrichissement année / label :', err);
      }
    }

    try {
      const authToken = await getStudioAccessToken();
      const audioResult = await enrichTracksWithAudioFeatures(tracks, { authToken });
      if (audioResult.updated) changed = true;
      if (audioResult.failedBatches > 0) {
        console.warn('Enrichissement audio partiel (ReccoBeats) :', audioResult.errors);
      }
    } catch (err) {
      console.warn('Enrichissement audio (ReccoBeats) :', err);
    }

    if (!changed) return;
    savePlaylistsData();
    if (isSupabaseConfigured) {
      try {
        await saveTracksMetadata(tracks);
      } catch (persistErr) {
        console.warn('Persistance métadonnées morceaux :', persistErr);
      }
    }
    if (slug === activePlaylistSlug) {
      renderTracks(tracks);
    }
  } finally {
    inFlightMetadataEnrichment.delete(slug);
  }
}

/** Enrichit manuellement la playlist active via ReccoBeats avec retour utilisateur. */
async function enrichActivePlaylistAudioInteractive() {
  if (!activePlaylistSlug || !playlists[activePlaylistSlug]) return;
  const playlist = playlists[activePlaylistSlug];
  const tracks = playlist.tracks || [];
  if (tracks.length === 0) return;

  const btn = document.getElementById('enrich-audio-btn');
  const label = btn?.querySelector('span');
  const originalLabel = label ? label.textContent : '';

  try {
    if (btn) btn.disabled = true;
    if (label) label.textContent = 'Analyse en cours…';

    const authToken = await getStudioAccessToken();
    const result = await enrichTracksWithAudioFeatures(tracks, { authToken });

    if (result.updated) {
      savePlaylistsData();
      if (isSupabaseConfigured) {
        await saveTracksMetadata(tracks);
      }
      renderTracks(tracks);
    }

    if (result.requested === 0 && !result.updated) {
      showNotificationModal({
        title: 'Métadonnées audio à jour',
        message: `Tous les morceaux de <strong>${escapeHTML(playlist.name)}</strong> disposent déjà de leurs données BPM / Camelot / Énergie.`,
        showPreviewBtn: false
      });
      return;
    }

    const unmatched = Math.max(0, result.requested - result.matched);
    const details = [];
    details.push(`<strong>${result.updatedCount}</strong> morceau(x) mis à jour sur <strong>${result.requested || result.updatedCount}</strong> analysé(s) via ReccoBeats.`);
    if (unmatched > 0) {
      details.push(`${unmatched} morceau(x) non référencé(s) dans ReccoBeats.`);
    }
    if (result.failedBatches > 0) {
      details.push(`Attention : ${result.failedBatches} lot(s) ont échoué (${escapeHTML(result.errors.join(', '))}).`);
    }

    showNotificationModal({
      title: 'Métadonnées audio mises à jour',
      message: details.join('<br><br>'),
      showPreviewBtn: false
    });
  } catch (err) {
    console.error('Enrichissement audio :', err);
    showNotificationModal({
      title: 'Enrichissement audio impossible',
      message: `Impossible de récupérer les données BPM / Camelot via ReccoBeats (${escapeHTML(err.message || 'AUDIO_FEATURES_FAILED')}).`,
      showPreviewBtn: false
    });
  } finally {
    if (btn) btn.disabled = false;
    if (label) label.textContent = originalLabel || 'Actualiser BPM / Camelot';
  }
}

/** Met à jour BPM / Camelot / Énergie sur toutes les playlists existantes. */
async function backfillAllPlaylistsAudioInteractive() {
  const slugs = getSortedPlaylistSlugs(playlists);
  if (slugs.length === 0) return;

  const btn = document.getElementById('backfill-all-audio-btn');
  const label = btn?.querySelector('.backfill-audio-btn-label');
  const originalLabel = label ? label.textContent : '';

  let totalRequested = 0;
  let totalMatched = 0;
  let totalUpdated = 0;
  let playlistsUpdated = 0;
  const failures = [];

  try {
    if (btn) btn.disabled = true;
    const authToken = await getStudioAccessToken();

    for (let i = 0; i < slugs.length; i += 1) {
      const slug = slugs[i];
      const playlist = playlists[slug];
      const tracks = playlist?.tracks || [];
      if (label) label.textContent = `Enrichissement ${i + 1}/${slugs.length}…`;
      if (tracks.length === 0) continue;

      try {
        const result = await enrichTracksWithAudioFeatures(tracks, { authToken });
        totalRequested += result.requested;
        totalMatched += result.matched;
        totalUpdated += result.updatedCount;
        if (result.updated) {
          playlistsUpdated += 1;
          if (isSupabaseConfigured) {
            await saveTracksMetadata(tracks);
          }
        }
        if (result.failedBatches > 0) {
          failures.push(`${playlist.name} (${result.errors.join(', ')})`);
        }
      } catch (err) {
        failures.push(`${playlist.name} (${err.message || 'erreur'})`);
      }
    }

    savePlaylistsData();
    if (activePlaylistSlug && playlists[activePlaylistSlug]) {
      renderTracks(playlists[activePlaylistSlug].tracks || []);
    }

    const lines = [
      `<strong>${slugs.length}</strong> playlist(s) parcourue(s) — <strong>${totalUpdated}</strong> morceau(x) enrichi(s) dans <strong>${playlistsUpdated}</strong> playlist(s).`
    ];
    if (totalRequested === 0 && totalUpdated === 0 && failures.length === 0) {
      lines.push('Toutes les playlists existantes étaient déjà à jour.');
    } else if (totalRequested > totalMatched) {
      lines.push(`${totalRequested - totalMatched} morceau(x) non référencé(s) sur ReccoBeats.`);
    }
    if (failures.length > 0) {
      lines.push(`Erreurs partielles : ${escapeHTML(failures.join(' ; '))}`);
    }

    showNotificationModal({
      title: 'Mise à jour BPM / Camelot terminée',
      message: lines.join('<br><br>'),
      showPreviewBtn: false
    });
  } catch (err) {
    console.error('Backfill audio global :', err);
    showNotificationModal({
      title: 'Mise à jour audio interrompue',
      message: `Erreur lors de la mise à jour globale : ${escapeHTML(err.message || 'AUDIO_FEATURES_FAILED')}.`,
      showPreviewBtn: false
    });
  } finally {
    if (btn) btn.disabled = false;
    if (label) label.textContent = originalLabel || 'Enrichir BPM / Camelot (toutes)';
  }
}

/** Avant publication : complète année/label (Spotify) et audio (ReccoBeats) en base. */
async function enrichAndPersistAllTrackMetadata() {
  const spotifyToken = await getValidAccessToken();
  const authToken = await getStudioAccessToken();
  if (!spotifyToken) {
    console.warn('Publication sans Spotify : année / label non enrichis.');
  }

  for (const playlist of Object.values(playlists)) {
    const tracks = playlist?.tracks;
    if (!Array.isArray(tracks) || tracks.length === 0) continue;
    let changed = false;

    if (spotifyToken) {
      try {
        if (await enrichTracksMetadata(tracks, spotifyToken)) changed = true;
      } catch (err) {
        console.warn('Enrichissement année / label publication :', err);
      }
    }

    try {
      const audioResult = await enrichTracksWithAudioFeatures(tracks, { authToken });
      if (audioResult.updated) changed = true;
    } catch (err) {
      console.warn('Enrichissement audio publication :', err);
    }

    if (changed) {
      try {
        await saveTracksMetadata(tracks);
      } catch (err) {
        console.warn('Persistance métadonnées publication :', err);
      }
    }
  }
  savePlaylistsData();
  if (activePlaylistSlug && playlists[activePlaylistSlug]) {
    renderTracks(playlists[activePlaylistSlug].tracks || []);
  }
}

function renderAutoSyncState(playlist) {
  const button = document.getElementById('auto-sync-playlist-btn');
  if (!button || !isSupabaseConfigured) return;
  const label = button.querySelector('.auto-sync-btn-label');
  if (label) label.textContent = playlist._autoSync ? 'Sync auto : oui' : 'Sync auto : non';
  button.classList.toggle('active', Boolean(playlist._autoSync));
  button.title = playlist._lastSyncStatus
    ? `Dernier état : ${playlist._lastSyncStatus}`
    : 'Activer ou désactiver la synchronisation Spotify quotidienne';
}

async function toggleActivePlaylistAutoSync() {
  const playlist = playlists[activePlaylistSlug];
  if (!playlist) return;
  const button = document.getElementById('auto-sync-playlist-btn');
  if (button) button.disabled = true;
  try {
    const saved = await setPlaylistAutoSync(playlist, !playlist._autoSync);
    playlist._autoSync = saved.auto_sync;
    playlist._revision = saved.revision;
    renderAutoSyncState(playlist);
  } catch (error) {
    console.error('Synchronisation automatique :', error);
    showNotificationModal({
      title: 'Modification impossible',
      message: 'Le réglage de synchronisation automatique n’a pas pu être enregistré.',
      showPreviewBtn: false
    });
  } finally {
    if (button) button.disabled = false;
  }
}

// Initialise l'éditeur de description de playlist
function setupDescriptionEditor() {
  if (!playlistDescriptionContainer) return;
  playlistDescriptionContainer.onclick = () => {
    if (!activePlaylistSlug || !playlists[activePlaylistSlug]) return;
    if (playlistDescriptionContainer.querySelector('.hero-description-editor')) return;
    enterEditPlaylistDescriptionMode();
  };
}

// Ouvre l'éditeur de description en ligne
function enterEditPlaylistDescriptionMode() {
  const currentPlaylist = playlists[activePlaylistSlug];
  if (!currentPlaylist) return;

  const currentDesc = currentPlaylist.description || '';

  playlistDescriptionContainer.innerHTML = `
    <div class="hero-description-editor">
      <textarea class="hero-description-textarea" placeholder="Rédigez la description de cette playlist...">${currentDesc}</textarea>
      <div class="editor-actions">
        <button class="editor-btn cancel-btn">Annuler</button>
        <button class="editor-btn save-btn">Enregistrer</button>
      </div>
    </div>
  `;

  const textarea = playlistDescriptionContainer.querySelector('.hero-description-textarea');
  textarea.focus();
  const len = textarea.value.length;
  textarea.setSelectionRange(len, len);

  const cancelBtn = playlistDescriptionContainer.querySelector('.cancel-btn');
  cancelBtn.onclick = (e) => {
    e.stopPropagation();
    renderPlaylistDescription();
  };

  const saveBtn = playlistDescriptionContainer.querySelector('.save-btn');
  saveBtn.onclick = async (e) => {
    e.stopPropagation();
    const newDesc = textarea.value.trim();
    const recoveryKey = `melomanie_recovery_description_${activePlaylistSlug}`;
    window.localStorage.setItem(recoveryKey, newDesc);
    saveBtn.disabled = true;
    saveBtn.textContent = 'Enregistrement…';
    try {
      if (isSupabaseConfigured) {
        const saved = await savePlaylistDescription(currentPlaylist, newDesc);
        currentPlaylist._revision = saved.revision;
      }
      currentPlaylist.description = newDesc;
      savePlaylistsData();
      window.localStorage.removeItem(recoveryKey);
      renderPlaylistDescription();
    } catch (error) {
      console.error('Sauvegarde de la description :', error);
      saveBtn.disabled = false;
      saveBtn.textContent = error.message === 'EDIT_CONFLICT' ? 'Conflit - recharger' : 'Réessayer';
      showNotificationModal({
        title: error.message === 'EDIT_CONFLICT' ? 'Conflit de modification' : 'Échec de sauvegarde',
        message: 'Votre texte reste conservé dans ce navigateur. Rechargez les données avant de réessayer.',
        showPreviewBtn: false
      });
    }
  };
}

// Affiche la description actuelle de la playlist avec tooltip d'édition
function renderPlaylistDescription() {
  if (!playlistDescriptionContainer) return;
  const currentPlaylist = playlists[activePlaylistSlug];
  const realDesc = currentPlaylist ? (currentPlaylist.description || '').trim() : '';

  // Sans description, on affiche une invite discrète plutôt qu'une phrase
  // d'excuse composée comme un chapô.
  const descText = realDesc || "Ajouter une description";
  const placeholderClass = realDesc ? '' : ' is-placeholder';

  playlistDescriptionContainer.innerHTML = `
    <p class="hero-description${placeholderClass}" id="playlist-description" title="Cliquer pour modifier la description de cette playlist">
      ${descText}
    </p>
  `;
}

// Affiche ou masque l'état vide
function showEmptyState(show) {
  if (show) {
    tracksGrid.classList.add('hidden');
    loadingOrEmpty.classList.remove('hidden');
    document.getElementById('hero-area').classList.remove('hidden');
    playlistName.textContent = "Le Son de la Curiosité";
    playlistDescription.textContent = "Importez une playlist Spotify ci-dessus pour afficher votre sélection musicale d'exception.";
    playlistSpotifyLink.classList.add('hidden');
  } else {
    tracksGrid.classList.remove('hidden');
    loadingOrEmpty.classList.add('hidden');
    document.getElementById('hero-area').classList.remove('hidden');
    playlistSpotifyLink.classList.remove('hidden');
  }
}

// Affiche un loader global au démarrage
function showGlobalLoading(show, message = "") {
  // Optionnel : on peut changer le bouton d'import en loader
}

// Gère le rendu de la grille de morceaux
function renderTracks(tracks) {
  tracksGrid.innerHTML = '';

  if (tracks.length === 0) {
    tracksGrid.innerHTML = `<p class="empty-state-desc">Cette playlist est vide.</p>`;
    return;
  }

  tracks.forEach((track, index) => {
    const card = document.createElement('div');
    card.className = 'song-card double-bezel-shell';
    card.id = `card-${track.id}`;
    card.dataset.trackId = track.id;
    card.dataset.index = index;
    card.style.animationDelay = `${index * 60}ms`;
    card.draggable = false;
    
    const isCurrent = currentPlayingTrack && currentPlayingTrack.id === track.id;
    if (isCurrent && isPlaying) {
      card.classList.add('playing');
    }

    // Bouton d'écoute avec Button-in-Button architecture et picto chevauché Spotify + Play
    let playIconSVG = (isCurrent && isPlaying)
      ? `<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1.5"/><rect x="14" y="4" width="4" height="16" rx="1.5"/></svg>`
      : getSpotifyPlayComboSVG();

    card.innerHTML = `
      <div class="double-bezel-core song-card-inner">
        <div class="album-art-wrapper">
          <img class="album-art" src="${track.image || 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'}" alt="${track.album}" loading="lazy">
          <div class="play-overlay">
            <button class="play-card-btn group" data-id="${track.id}" title="Écouter le morceau directement sur la page">
              <span class="btn-icon-bubble">
                ${playIconSVG}
              </span>
            </button>
          </div>
        </div>
        <div class="song-info">
          <div class="song-title-row">
            <button type="button" class="track-drag-handle" title="Glisser pour réordonner" aria-label="Glisser pour réordonner">
              <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                <circle cx="5.5" cy="3.5" r="1.25"></circle>
                <circle cx="10.5" cy="3.5" r="1.25"></circle>
                <circle cx="5.5" cy="8" r="1.25"></circle>
                <circle cx="10.5" cy="8" r="1.25"></circle>
                <circle cx="5.5" cy="12.5" r="1.25"></circle>
                <circle cx="10.5" cy="12.5" r="1.25"></circle>
              </svg>
            </button>
            <h3 class="song-title" title="${track.title}">${track.title}</h3>
            ${getTrackYearHTML(track)}
            <a href="${track.url}" target="_blank" class="spotify-link-icon" title="Ouvrir sur Spotify">
              <svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20"><path d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2zm4.586 14.424c-.18.295-.565.387-.86.207-2.377-1.454-5.37-1.783-8.893-.982-.336.075-.668-.135-.744-.47-.077-.337.135-.669.47-.745 3.85-.88 7.15-.506 9.818 1.13.296.18.387.563.209.86zm1.224-2.72c-.227.367-.707.487-1.074.26-2.72-1.672-6.87-2.157-10.077-1.182-.413.125-.845-.108-.97-.52-.125-.413.108-.847.52-.973 3.67-1.114 8.24-.57 11.35 1.345.366.226.486.705.26 1.07zm.106-2.833C14.382 8.87 8.544 8.677 5.16 9.704c-.52.158-1.066-.144-1.224-.662-.158-.52.143-1.067.662-1.224 3.886-1.18 10.33-.96 14.39 1.45.47.28.623.89.344 1.357-.28.47-.89.622-1.358.344z"/></svg>
            </a>
          </div>
          <p class="song-artist">${getArtistHTML(track)}</p>
          ${getTrackAlbumRowHTML(track)}
        </div>
        ${getTrackMetadataHTML(track)}
        <div class="comment-container" id="comment-container-${track.id}">
          <!-- Injecté dynamiquement -->
        </div>
      </div>
    `;

    // Événement d'écoute (clic sur pochette, bouton play ou icône Spotify)
    const artWrapper = card.querySelector('.album-art-wrapper');
    if (artWrapper) {
      artWrapper.style.cursor = 'pointer';
      artWrapper.onclick = (e) => {
        e.stopPropagation();
        handlePlayClick(track);
      };
    }

    const playBtn = card.querySelector('.play-card-btn');
    if (playBtn) {
      playBtn.onclick = (e) => {
        e.stopPropagation();
        handlePlayClick(track);
      };
    }

    const spotifyIcon = card.querySelector('.spotify-link-icon');
    if (spotifyIcon) {
      spotifyIcon.onclick = (e) => {
        e.stopPropagation();
      };
    }

    // Rendre l'espace commentaire
    const commentWrapper = card.querySelector(`.comment-container`);
    renderCommentField(track, commentWrapper);

    // Drag and drop for reordering
    setupTrackDragAndDrop(card, index);

    tracksGrid.appendChild(card);
  });
}

// Affiche le commentaire ou l'éditeur selon l'état du morceau
function renderCommentField(track, wrapper) {
  wrapper.innerHTML = '';

  if (track.comment) {
    // Mode affichage
    const box = document.createElement('div');
    box.className = 'song-comment-box';
    box.title = 'Cliquer pour modifier votre commentaire';
    box.innerHTML = `<span class="comment-quote-mark">“</span><span class="comment-content">${track.comment}</span>`;
    box.onclick = () => enterEditCommentMode(track, wrapper);
    wrapper.appendChild(box);
  } else {
    // Mode "+ Ajouter un commentaire"
    const addBtn = document.createElement('button');
    addBtn.className = 'add-comment-trigger-btn group';
    addBtn.innerHTML = `
      <span class="add-icon-circle">+</span>
      <span>Ajouter une note ou critique</span>
    `;
    addBtn.onclick = () => enterEditCommentMode(track, wrapper);
    wrapper.appendChild(addBtn);
  }
}

// Passe en mode d'édition de commentaire
function enterEditCommentMode(track, wrapper) {
  const recoveryKey = `melomanie_recovery_comment_${track._dbId || track.id}`;
  const recoveredComment = window.localStorage.getItem(recoveryKey);
  wrapper.innerHTML = `
    <div class="comment-editor-wrapper">
      <textarea class="song-comment-textarea" placeholder="Que pensez-vous de ce morceau ? (Vos impressions, souvenirs, critique...)"></textarea>
      <div class="editor-actions">
        <button class="editor-btn cancel-btn">Annuler</button>
        <button class="editor-btn save-btn">Enregistrer</button>
      </div>
    </div>
  `;

  // Focus sur la zone de texte
  const textarea = wrapper.querySelector('.song-comment-textarea');
  textarea.value = recoveredComment ?? track.comment ?? '';
  textarea.focus();
  
  // Placer le curseur à la fin du texte
  const len = textarea.value.length;
  textarea.setSelectionRange(len, len);

  // Annuler
  wrapper.querySelector('.cancel-btn').onclick = () => {
    window.localStorage.removeItem(recoveryKey);
    renderCommentField(track, wrapper);
  };

  // Sauvegarder
  wrapper.querySelector('.save-btn').onclick = async () => {
    const val = textarea.value.trim();
    const saveBtn = wrapper.querySelector('.save-btn');
    window.localStorage.setItem(recoveryKey, val);
    saveBtn.disabled = true;
    saveBtn.textContent = 'Enregistrement…';

    try {
      if (isSupabaseConfigured) {
        const saved = await saveTrackComment(track, val);
        track._revision = saved.revision;
      }

      track.comment = val;
      const currentPlaylist = playlists[activePlaylistSlug];
      const trackIndex = currentPlaylist.tracks.findIndex(candidate =>
        track._dbId
          ? candidate._dbId === track._dbId
          : candidate.id === track.id
      );
      if (trackIndex > -1) currentPlaylist.tracks[trackIndex].comment = val;

      savePlaylistsData();
      window.localStorage.removeItem(recoveryKey);
      renderCommentField(track, wrapper);
    } catch (error) {
      console.error('Sauvegarde du commentaire :', error);
      saveBtn.disabled = false;
      const isConflict = error.message === 'EDIT_CONFLICT';
      const isTimeout = error.message === 'COMMENT_SAVE_TIMEOUT';
      saveBtn.textContent = isConflict ? 'Conflit - recharger' : 'Réessayer';
      showNotificationModal({
        title: isConflict
          ? 'Conflit de modification'
          : isTimeout
            ? 'Enregistrement trop long'
            : 'Échec de sauvegarde',
        message: isTimeout
          ? 'La réponse du serveur tarde. Votre commentaire reste conservé dans ce navigateur. Rechargez la page pour vérifier s’il a été enregistré avant de réessayer.'
          : 'Votre commentaire est conservé dans ce navigateur et n’a pas été écrasé.',
        showPreviewBtn: false
      });
    }
  };
}

// --- LECTEUR AUDIO ---

// Gère le clic d'écoute
function handlePlayClick(track) {
  if (currentPlayingTrack && currentPlayingTrack.id === track.id) {
    if (isPlaying) {
      pauseTrack();
    } else {
      playTrack();
    }
  } else {
    selectAndPlayTrack(track);
  }
}

// Nettoie et normalise une chaîne pour la comparaison
function normalizeStrForMatch(str) {
  if (!str) return '';
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Vérifie qu'un résultat iTunes correspond véritablement au morceau Spotify demandé
function verifyiTunesMatch(track, candidate) {
  if (!candidate || !candidate.previewUrl) return false;

  const spotifyTitle = normalizeStrForMatch(track.title);
  const primaryArtist = normalizeStrForMatch(
    Array.isArray(track.artists) && track.artists.length > 0
      ? track.artists[0].name
      : (track.artist || '')
  );

  const candTitle = normalizeStrForMatch(candidate.trackName);
  const candArtist = normalizeStrForMatch(candidate.artistName);

  if (!spotifyTitle || !primaryArtist) return false;

  // Nettoyage des titres (retrait des éléments entre parenthèses ou crochets comme feat., remix, live)
  const cleanSpotifyTitle = spotifyTitle.replace(/\(.*?\)|\[.*?\]|-.*$/g, '').trim();
  const cleanCandTitle = candTitle.replace(/\(.*?\)|\[.*?\]|-.*$/g, '').trim();

  const titleMatches = (
    candTitle.includes(cleanSpotifyTitle) ||
    spotifyTitle.includes(cleanCandTitle) ||
    (cleanSpotifyTitle.length >= 3 && cleanCandTitle.includes(cleanSpotifyTitle)) ||
    (cleanCandTitle.length >= 3 && cleanSpotifyTitle.includes(cleanCandTitle))
  );

  if (!titleMatches) return false;

  const artistFirstWord = primaryArtist.split(' ')[0];
  const artistMatches = (
    candArtist.includes(primaryArtist) ||
    primaryArtist.includes(candArtist) ||
    (artistFirstWord.length >= 3 && candArtist.includes(artistFirstWord))
  );

  return artistMatches;
}

// Récupère une URL audio lisible en direct (preview direct Spotify ou secours iTunes instantané vérifié)
async function getTrackAudioUrl(track) {
  if (track.previewUrl && track.previewUrl.trim() !== '') return track.previewUrl;

  try {
    const artistName = Array.isArray(track.artists) && track.artists.length > 0 ? track.artists[0].name : (track.artist || '');
    const cleanTitle = (track.title || '').replace(/\(.*?\)|\[.*?\]/g, '').trim();
    const query = `${artistName} ${cleanTitle}`;
    const res = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=5`);
    if (res.ok) {
      const data = await res.json();
      if (data.results && data.results.length > 0) {
        const match = data.results.find(candidate => verifyiTunesMatch(track, candidate));
        if (match && match.previewUrl) {
          track.previewUrl = match.previewUrl;
          return track.previewUrl;
        }
      }
    }
  } catch (err) {
    console.warn("Erreur fallback audio iTunes :", err);
  }

  return null;
}

// Lance la lecture d'un morceau directement sur la page
async function selectAndPlayTrack(track) {
  if (currentPlayingTrack) {
    const oldCard = document.getElementById(`card-${currentPlayingTrack.id}`);
    if (oldCard) {
      oldCard.classList.remove('playing');
      updateCardPlayButton(oldCard, false);
    }
  }

  currentPlayingTrack = track;

  const playerCustomUI = document.getElementById('player-custom-ui');
  const spotifyEmbedContainer = document.getElementById('spotify-embed-container');
  const spotifyEmbedIframe = document.getElementById('spotify-embed-iframe');

  // Mettre à jour et afficher le lecteur immédiatement avec les métadonnées
  playerArt.src = track.image || '';
  playerTitle.textContent = track.title;
  playerArtist.innerHTML = getArtistHTML(track);
  playerSpotifyLinkIcon.href = track.url;
  globalPlayer.classList.add('visible');

  // Récupérer le flux audio direct (avec fallback instantané si preview Spotify absente)
  const audioUrl = await getTrackAudioUrl(track);

  if (playerCustomUI) playerCustomUI.classList.remove('hidden');
  if (spotifyEmbedContainer) spotifyEmbedContainer.classList.add('hidden');

  if (audioUrl) {
    isPlaying = true;

    if (audio) {
      audio.pause();
    }

    audio = new Audio(audioUrl);
    audio.volume = currentVolume;

    audio.addEventListener('timeupdate', updateProgressBar);
    audio.addEventListener('loadedmetadata', () => {
      timeDuration.textContent = formatTime(audio.duration);
    });
    audio.addEventListener('ended', () => {
      playNext();
    });

    const newCard = document.getElementById(`card-${track.id}`);
    if (newCard) {
      newCard.classList.add('playing');
      updateCardPlayButton(newCard, true);
    }

    try {
      await audio.play();
    } catch (e) {
      console.error("Échec du démarrage de la lecture :", e);
    }

    updateGlobalPlayerUI();
  } else {
    // Si aucune source audio 30s n'est disponible, on reste sur la page avec le statut indisponible
    if (audio) {
      audio.pause();
    }
    audio = null;
    isPlaying = false;

    if (progressBarFill) progressBarFill.style.width = '0%';
    if (timeCurrent) timeCurrent.textContent = "--:--";
    if (timeDuration) timeDuration.textContent = "Indisponible";

    updateGlobalPlayerUI();
  }
}

function playTrack() {
  if (!audio) return;
  isPlaying = true;
  audio.play();
  
  const card = document.getElementById(`card-${currentPlayingTrack.id}`);
  if (card) {
    card.classList.add('playing');
    updateCardPlayButton(card, true);
  }
  updateGlobalPlayerUI();
}

function pauseTrack() {
  if (!audio) return;
  isPlaying = false;
  audio.pause();
  
  const card = document.getElementById(`card-${currentPlayingTrack.id}`);
  if (card) {
    card.classList.remove('playing');
    updateCardPlayButton(card, false);
  }
  updateGlobalPlayerUI();
}

function playNext() {
  if (!currentPlayingTrack || playlistTracks.length === 0) return;
  const currentIndex = playlistTracks.findIndex(t => t.id === currentPlayingTrack.id);
  const nextIndex = (currentIndex + 1) % playlistTracks.length;
  selectAndPlayTrack(playlistTracks[nextIndex]);
}

function playPrev() {
  if (!currentPlayingTrack || playlistTracks.length === 0) return;
  const currentIndex = playlistTracks.findIndex(t => t.id === currentPlayingTrack.id);
  const prevIndex = (currentIndex - 1 + playlistTracks.length) % playlistTracks.length;
  selectAndPlayTrack(playlistTracks[prevIndex]);
}

function updateCardPlayButton(cardElement, playing) {
  const btn = cardElement.querySelector('.play-card-btn');
  if (btn) {
    const bubble = btn.querySelector('.btn-icon-bubble') || btn;
    if (playing) {
      bubble.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1.5"/><rect x="14" y="4" width="4" height="16" rx="1.5"/></svg>`;
    } else {
      bubble.innerHTML = getSpotifyPlayComboSVG();
    }
  }
}

// Reflète l'état de lecture sur les boutons d'écoute des cartes du catalogue.
function syncCatalogPlayButtons() {
  document.querySelectorAll('.playlist-play-btn').forEach(btn => {
    const pl = playlists[btn.getAttribute('data-slug')];
    const isThis = !!(
      isPlaying &&
      currentPlayingTrack &&
      pl &&
      Array.isArray(pl.tracks) &&
      pl.tracks.some(t => t.id === currentPlayingTrack.id)
    );
    btn.classList.toggle('is-playing', isThis);
  });
}

function updateGlobalPlayerUI() {
  syncCatalogPlayButtons();
  const equalizer = document.getElementById('player-equalizer');
  if (isPlaying) {
    playerPlayIcon.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1.5"/><rect x="14" y="4" width="4" height="16" rx="1.5"/></svg>`;
    if (equalizer) equalizer.classList.add('active');
  } else {
    playerPlayIcon.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>`;
    if (equalizer) equalizer.classList.remove('active');
  }
}

function hideGlobalPlayer() {
  globalPlayer.classList.remove('visible');
  if (audio) {
    audio.pause();
    audio = null;
  }
  currentPlayingTrack = null;
}

function setupPlayerEvents() {
  playerPlayBtn.onclick = () => {
    if (isPlaying) {
      pauseTrack();
    } else {
      playTrack();
    }
  };

  playerPrevBtn.onclick = playPrev;
  playerNextBtn.onclick = playNext;

  progressBarBg.onclick = (e) => {
    if (!audio) return;
    const rect = progressBarBg.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const percentage = clickX / rect.width;
    audio.currentTime = percentage * audio.duration;
    updateProgressBar();
  };

  volumeSlider.onclick = (e) => {
    const rect = volumeSlider.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    let percentage = clickX / rect.width;
    percentage = Math.max(0, Math.min(1, percentage));
    
    currentVolume = percentage;
    if (audio) audio.volume = currentVolume;
    volumeFill.style.width = `${percentage * 100}%`;
  };
}

function updateProgressBar() {
  if (!audio) return;
  const current = audio.currentTime;
  const duration = audio.duration || 30;
  const percent = (current / duration) * 100;
  
  progressBarFill.style.width = `${percent}%`;
  timeCurrent.textContent = formatTime(current);
}

function formatTime(seconds) {
  if (isNaN(seconds)) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

// --- FONCTIONS D'EXPORT & EFFACEMENT ---

function downloadJSON(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json;charset=utf-8'
  });
  const url = URL.createObjectURL(blob);
  const downloadAnchor = document.createElement('a');
  downloadAnchor.href = url;
  downloadAnchor.download = filename;
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
  URL.revokeObjectURL(url);
}

// Exporte une sauvegarde complète depuis Supabase, ou le catalogue local hors ligne.
async function exportPlaylistsToJSON() {
  if (isSupabaseConfigured) {
    exportJsonBtn.disabled = true;
    try {
      const {
        data: { session }
      } = await supabase.auth.getSession();
      if (!session) {
        alert("Reconnectez-vous avant d'exporter la sauvegarde.");
        return;
      }

      const response = await fetch('/api/backup', {
        headers: { Authorization: `Bearer ${session.access_token}` }
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.error || 'BACKUP_EXPORT_FAILED');
      }
      const backup = await response.json();
      const timestamp = (backup.exportedAt || new Date().toISOString()).replace(/[:.]/g, '-');
      downloadJSON(backup, `curation-studio-backup-${timestamp}.json`);
      return;
    } catch (error) {
      console.error('Export de sauvegarde :', error);
      alert("La sauvegarde n'a pas pu être téléchargée. Réessayez après avoir rechargé le Studio.");
      return;
    } finally {
      exportJsonBtn.disabled = false;
    }
  }

  if (Object.keys(playlists).length === 0) {
    alert("Aucune donnée à exporter.");
    return;
  }

  downloadJSON(playlists, "melomanie-export-playlists.json");
}

// Efface toutes les données locales
function clearAllPlaylists() {
  if (confirm("Voulez-vous vraiment effacer toutes les playlists et commentaires enregistrés dans ce navigateur ? Cette action est irréversible.")) {
    if (isPlaying) pauseTrack();
    window.localStorage.removeItem('melomanie_playlists');
    window.localStorage.removeItem('melomanie_active_slug');
    playlists = {};
    activePlaylistSlug = '';
    playlistTracks = [];
    populatePlaylistSelector();
    showEmptyState(true);
    alert("Toutes vos données locales ont été effacées.");
  }
}

// Helper pour générer le picto combiné (Spotify Logo + Play Badge superposé)
function getSpotifyPlayComboSVG() {
  return `
    <span class="spotify-play-combo hover-cover-mode">
      <svg class="spotify-svg" viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2zm4.586 14.424c-.18.295-.565.387-.86.207-2.377-1.454-5.37-1.783-8.893-.982-.336.075-.668-.135-.744-.47-.077-.337.135-.669.47-.745 3.85-.88 7.15-.506 9.818 1.13.296.18.387.563.209.86zm1.224-2.72c-.227.367-.707.487-1.074.26-2.72-1.672-6.87-2.157-10.077-1.182-.413.125-.845-.108-.97-.52-.125-.413.108-.847.52-.973 3.67-1.114 8.24-.57 11.35 1.345.366.226.486.705.26 1.07zm.106-2.833C14.382 8.87 8.544 8.677 5.16 9.704c-.52.158-1.066-.144-1.224-.662-.158-.52.143-1.067.662-1.224 3.886-1.18 10.33-.96 14.39 1.45.47.28.623.89.344 1.357-.28.47-.89.622-1.358.344z"/>
      </svg>
      <span class="play-badge-overlay">
        <svg viewBox="0 0 24 24" fill="currentColor"><polygon points="6 3 20 12 6 21 6 3"/></svg>
      </span>
    </span>
  `;
}

// Helper pour générer des liens cliquables vers Spotify pour les artistes
function getArtistHTML(track) {
  if (Array.isArray(track.artists) && track.artists.length > 0) {
    return track.artists.map(a => {
      const url = a.url || `https://open.spotify.com/search/${encodeURIComponent(a.name)}`;
      return `<a href="${url}" target="_blank" class="artist-link" title="Ouvrir la page de ${a.name} sur Spotify" onclick="event.stopPropagation()">${a.name}</a>`;
    }).join(', ');
  } else if (track.artistUrl) {
    return `<a href="${track.artistUrl}" target="_blank" class="artist-link" title="Ouvrir la page de l'artiste sur Spotify" onclick="event.stopPropagation()">${track.artist}</a>`;
  } else if (track.artist) {
    const artistNames = track.artist.split(', ');
    return artistNames.map(name => {
      const searchUrl = `https://open.spotify.com/search/${encodeURIComponent(name.trim())}`;
      return `<a href="${searchUrl}" target="_blank" class="artist-link" title="Ouvrir la page de ${name.trim()} sur Spotify" onclick="event.stopPropagation()">${name.trim()}</a>`;
    }).join(', ');
  }
  return 'Artiste inconnu';
}

function slugify(text) {
  return text
    .toString()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '-')
    .replace(/[^\w\-]+/g, '')
    .replace(/\-\-+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '');
}

function escapeHTML(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function getTrackYearHTML(track) {
  const year = track.year ? String(track.year).trim() : '';
  if (!year) return '';
  return `<span class="song-year">(${escapeHTML(year)})</span>`;
}

function getTrackAlbumRowHTML(track) {
  const album = track.album ? escapeHTML(track.album) : '';
  const label = track.label ? String(track.label).trim() : '';
  const labelHtml = label ? `<span class="song-label">${escapeHTML(label)}</span>` : '';
  if (!album && !labelHtml) return '';
  const albumHtml = album
    ? `<span class="song-album" title="${album}">${album}</span>`
    : '';
  return `<p class="song-album-row">${albumHtml}${labelHtml}</p>`;
}

/**
 * Generate HTML for track metadata badges (Camelot, BPM, Energy)
 * @param {Object} track - Track object
 * @returns {string} HTML for metadata badges
 */
function getTrackMetadataHTML(track) {
  const parsedCamelot = parseCamelot(track.camelot);
  const bpm = typeof track.bpm === 'number' && Number.isFinite(track.bpm) && track.bpm > 0 ? track.bpm : null;
  const energy =
    typeof track.energy === 'number' && Number.isFinite(track.energy) && track.energy >= 0 && track.energy <= 1
      ? track.energy
      : null;

  const hasAny = Boolean(parsedCamelot || bpm !== null || energy !== null);

  let camelotBadge;
  if (parsedCamelot) {
    const safeCamelot = escapeHTML(parsedCamelot.code);
    const modeLabel = parsedCamelot.letter === 'A' ? 'mineur' : 'majeur';
    const title = `Clé Camelot : ${safeCamelot} (${modeLabel})`;
    camelotBadge = `<span class="metadata-badge camelot-badge" data-camelot-num="${parsedCamelot.number}" data-camelot-mode="${parsedCamelot.letter}" title="${title}">${safeCamelot}</span>`;
  } else {
    camelotBadge = `<span class="metadata-badge metadata-placeholder camelot-badge" aria-hidden="true">—</span>`;
  }

  let bpmBadge;
  if (bpm !== null) {
    const bpmRounded = Math.round(bpm);
    bpmBadge = `<span class="metadata-badge bpm-badge" title="Tempo : ${bpmRounded} BPM">${bpmRounded}<span class="badge-unit">bpm</span></span>`;
  } else {
    bpmBadge = `<span class="metadata-badge metadata-placeholder bpm-badge" aria-hidden="true">—</span>`;
  }

  let energyBadge;
  if (energy !== null) {
    const energyPercent = Math.round(energy * 100);
    const level = energy < 0.4 ? 'low' : energy < 0.7 ? 'mid' : 'high';
    const levelLabel = level === 'low' ? 'calme' : level === 'mid' ? 'modérée' : 'intense';
    energyBadge = `<span class="metadata-badge energy-badge" data-energy-level="${level}" title="Énergie : ${energyPercent}% (${levelLabel})">${energyPercent}%</span>`;
  } else {
    energyBadge = `<span class="metadata-badge metadata-placeholder energy-badge" aria-hidden="true">—</span>`;
  }

  return `<div class="track-metadata-badges${hasAny ? '' : ' is-empty'}">${camelotBadge}${bpmBadge}${energyBadge}</div>`;
}

// Sort toolbar state
let currentSort = 'position';
let sortAscending = true;

// Smart Sort state
let smartSortModal = null;
let smartSortStrategy = 'hybrid';
let isSurpriseAnimating = false;

function isTrackOrderModifiedFromSaved(tracks) {
  if (!Array.isArray(tracks) || tracks.length < 2) return false;
  for (let i = 0; i < tracks.length; i += 1) {
    const pos = typeof tracks[i]?.position === 'number' ? tracks[i].position : i;
    if (i > 0) {
      const prevPos = typeof tracks[i - 1]?.position === 'number' ? tracks[i - 1].position : i - 1;
      if (pos < prevPos) return true;
    }
  }
  return false;
}

function updateSortToolbarUI() {
  const buttons = [
    document.getElementById('sort-by-camelot'),
    document.getElementById('sort-by-bpm'),
    document.getElementById('sort-by-energy'),
    document.getElementById('sort-by-position')
  ];
  buttons.forEach(btn => {
    if (btn) {
      btn.classList.toggle('active', btn.dataset.sort === currentSort);
    }
  });
  const sortDirectionLabel = document.getElementById('sort-direction-label');
  if (sortDirectionLabel) {
    sortDirectionLabel.textContent = sortAscending ? '↑↓' : '↓↑';
  }
  const saveOrderBtn = document.getElementById('save-sort-order-btn');
  if (saveOrderBtn) {
    const playlist = activePlaylistSlug ? playlists[activePlaylistSlug] : null;
    const orderChanged = Boolean(
      playlist &&
        (currentSort !== 'position' || !sortAscending) &&
        isTrackOrderModifiedFromSaved(playlist.tracks)
    );
    saveOrderBtn.classList.toggle('hidden', !orderChanged);
  }
}

// --- SMART SORT FUNCTIONS ---

/**
 * Persist the given track order to Supabase (or localStorage in local fallback)
 * and update saved track positions.
 */
async function persistTrackOrder(playlist, orderedTracks) {
  if (!playlist || !Array.isArray(orderedTracks) || orderedTracks.length === 0) return;

  if (isSupabaseConfigured) {
    const updated = await saveTracksOrder(playlist, orderedTracks);
    if (updated?.playlistRevision) playlist._revision = updated.playlistRevision;
  }

  playlist.tracks = orderedTracks;
  playlistTracks = orderedTracks;
  updateTrackPositions(playlist);
  savePlaylistsData();
}

/**
 * Create the Smart Sort modal with visualization (uses native DOM listeners
 * and the Studio's Lookbook .modal-backdrop / .modal-card classes).
 */
function createSmartSortModal() {
  if (smartSortModal) return;

  smartSortModal = document.createElement('div');
  smartSortModal.id = 'smart-sort-modal';
  smartSortModal.className = 'modal-backdrop hidden';

  const options = getSmartSortOptions();

  smartSortModal.innerHTML = `
    <div class="modal-card smart-sort-modal-card" role="dialog" aria-modal="true" aria-labelledby="smart-sort-title">
      <div class="modal-inner smart-sort-inner">
        <div class="smart-sort-topbar">
          <div class="smart-sort-heading">
            <span class="smart-sort-eyebrow">Smart Sort · Curation</span>
            <div class="smart-sort-title-line">
              <h3 class="modal-title" id="smart-sort-title">Réorganiser la sélection</h3>
              <span class="smart-sort-meta" id="smart-sort-playlist-meta"></span>
            </div>
          </div>
          <div class="smart-sort-topbar-actions">
            <button type="button" class="btn-surprise" id="surprise-me-btn" title="Choisir une stratégie au hasard">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="16 3 21 3 21 8"></polyline>
                <line x1="4" y1="20" x2="21" y2="3"></line>
                <polyline points="21 16 21 21 16 21"></polyline>
                <line x1="15" y1="15" x2="21" y2="21"></line>
                <line x1="4" y1="4" x2="9" y2="9"></line>
              </svg>
              <span class="btn-surprise-label">Surprise</span>
            </button>
            <button type="button" id="close-smart-sort-modal" class="close-modal-btn" title="Fermer" aria-label="Fermer">&times;</button>
          </div>
        </div>

        <div class="smart-sort-options" role="radiogroup" aria-label="Stratégie de tri">
          ${options.map((opt, idx) => `
            <label class="smart-sort-option">
              <input type="radio" name="smart-sort-strategy" value="${escapeHTML(opt.id)}" ${idx === 0 ? 'checked' : ''}>
              <span class="option-code">${escapeHTML(opt.code || String(idx + 1).padStart(2, '0'))}</span>
              <strong class="option-name">${escapeHTML(opt.name)}</strong>
              <span class="option-desc">${escapeHTML(opt.description)}</span>
            </label>
          `).join('')}
        </div>

        <div id="smart-sort-preview" class="smart-sort-preview">
          <p class="preview-title">Sélectionnez une stratégie pour voir la prévisualisation</p>
        </div>

        <div class="modal-actions smart-sort-footer">
          <span class="smart-sort-footer-note">L’ordre d’origine reste récupérable tant qu’il n’est pas enregistré.</span>
          <div class="smart-sort-footer-btns">
            <button type="button" id="cancel-smart-sort-btn" class="nav-action-pill">Annuler</button>
            <button type="button" id="preview-apply-smart-sort-btn" class="nav-action-pill">Aperçu</button>
            <button type="button" id="save-apply-smart-sort-btn" class="nav-action-pill highlight">Appliquer &amp; enregistrer</button>
          </div>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(smartSortModal);

  const closeBtn = smartSortModal.querySelector('#close-smart-sort-modal');
  const cancelBtn = smartSortModal.querySelector('#cancel-smart-sort-btn');
  const surpriseBtn = smartSortModal.querySelector('#surprise-me-btn');
  const previewApplyBtn = smartSortModal.querySelector('#preview-apply-smart-sort-btn');
  const saveApplyBtn = smartSortModal.querySelector('#save-apply-smart-sort-btn');

  closeBtn?.addEventListener('click', hideSmartSortModal);
  cancelBtn?.addEventListener('click', hideSmartSortModal);
  surpriseBtn?.addEventListener('click', surpriseMe);
  previewApplyBtn?.addEventListener('click', () => applySmartSortFromModal({ persist: false }));
  saveApplyBtn?.addEventListener('click', () => applySmartSortFromModal({ persist: true }));

  smartSortModal.addEventListener('click', (e) => {
    if (e.target === smartSortModal) hideSmartSortModal();
  });

  smartSortModal.querySelectorAll('input[name="smart-sort-strategy"]').forEach(radio => {
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      smartSortStrategy = radio.value;
      updateSmartSortPreview();
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && smartSortModal && !smartSortModal.classList.contains('hidden')) {
      hideSmartSortModal();
    }
  });
}

/**
 * Update the visualization preview in the modal
 */
function updateSmartSortPreview() {
  const previewContainer = document.getElementById('smart-sort-preview');
  if (!previewContainer || !activePlaylistSlug || !playlists[activePlaylistSlug]) {
    return;
  }

  const playlist = playlists[activePlaylistSlug];
  const originalTracks = [...playlist.tracks];
  const sortedTracks = applySmartSort(originalTracks, smartSortStrategy);

  const metaEl = document.getElementById('smart-sort-playlist-meta');
  if (metaEl) {
    const analyzed = originalTracks.filter(
      t =>
        (typeof t.bpm === 'number' && t.bpm > 0) ||
        (typeof t.energy === 'number' && t.energy >= 0) ||
        Boolean(parseCamelot(t.camelot))
    ).length;
    metaEl.textContent = `${playlist.name} · ${originalTracks.length} titres (${analyzed} analysés)`;
  }

  previewContainer.innerHTML = createComparisonVisualization(originalTracks, sortedTracks);
}

/**
 * Apply Smart Sort from the modal (either non-destructive preview or immediate DB save)
 */
async function applySmartSortFromModal({ persist = false } = {}) {
  if (!activePlaylistSlug || !playlists[activePlaylistSlug]) return;

  const playlist = playlists[activePlaylistSlug];
  const strategyUsed = smartSortStrategy;
  const strategyLabel = getSmartSortOptions().find(o => o.id === strategyUsed)?.name || strategyUsed;
  const sortedTracks = applySmartSort(playlist.tracks, strategyUsed);

  if (persist) {
    const saveBtn = document.getElementById('save-apply-smart-sort-btn');
    try {
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = 'Enregistrement…';
      }
      await persistTrackOrder(playlist, sortedTracks);
      currentSort = 'position';
      sortAscending = true;
      renderTracks(playlist.tracks);
      updateSortToolbarUI();
      hideSmartSortModal();
      showNotificationModal({
        title: 'Smart Sort enregistré',
        message: `L’ordre « <strong>${escapeHTML(strategyLabel)}</strong> » a été appliqué et enregistré.`,
        showPreviewBtn: false
      });
    } catch (error) {
      console.error('Sauvegarde Smart Sort :', error);
      showNotificationModal({
        title: 'Enregistrement impossible',
        message: `Le Smart Sort n’a pas pu être enregistré (${escapeHTML(error.message || 'TRACK_REORDER_FAILED')}).`,
        showPreviewBtn: false
      });
    } finally {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Appliquer & enregistrer';
      }
    }
    return;
  }

  // Non-destructive preview: keeps saved track.position intact so "Position" reverts
  // and "Enregistrer l'ordre" appears in the toolbar.
  playlist.tracks = sortedTracks;
  playlistTracks = sortedTracks;
  currentSort = 'smart';
  sortAscending = true;
  renderTracks(sortedTracks);
  updateSortToolbarUI();
  hideSmartSortModal();
}

/**
 * Surprise Me - Choose a random Smart Sort strategy with guarded animation
 */
function surpriseMe() {
  if (isSurpriseAnimating || !smartSortModal) return;

  const options = getSmartSortOptions();
  const randomOption = options[Math.floor(Math.random() * options.length)];
  const radioButtons = smartSortModal.querySelectorAll('input[name="smart-sort-strategy"]');
  const btn = document.getElementById('surprise-me-btn');

  isSurpriseAnimating = true;
  if (btn) btn.disabled = true;

  let step = 0;
  const totalSteps = 6;

  const animate = () => {
    const randomIdx = Math.floor(Math.random() * radioButtons.length);
    radioButtons.forEach((rb, idx) => {
      rb.checked = idx === randomIdx;
    });

    if (step < totalSteps) {
      step += 1;
      window.setTimeout(animate, 50 + step * 20);
      return;
    }

    smartSortStrategy = randomOption.id;
    radioButtons.forEach(rb => {
      rb.checked = rb.value === randomOption.id;
    });
    updateSmartSortPreview();
    isSurpriseAnimating = false;

    if (btn) {
      const labelEl = btn.querySelector('.btn-surprise-label');
      btn.disabled = false;
      if (labelEl) labelEl.textContent = randomOption.name;
      window.setTimeout(() => {
        if (labelEl && !isSurpriseAnimating) labelEl.textContent = 'Surprise';
      }, 2000);
    }
  };

  animate();
}

/**
 * Show the Smart Sort modal with the requested initial strategy
 */
function showSmartSortModal(initialStrategy = 'hybrid') {
  if (!smartSortModal) {
    createSmartSortModal();
  }

  smartSortStrategy = initialStrategy;
  const targetRadio = smartSortModal.querySelector(
    `input[name="smart-sort-strategy"][value="${initialStrategy}"]`
  );
  if (targetRadio) {
    targetRadio.checked = true;
  }

  smartSortModal.classList.remove('hidden');
  updateSmartSortPreview();

  if (targetRadio) targetRadio.focus();
}

/**
 * Hide the Smart Sort modal
 */
function hideSmartSortModal() {
  if (smartSortModal) {
    smartSortModal.classList.add('hidden');
  }
}

/**
 * Toggle Smart Sort modal
 */
function toggleSmartSortModal() {
  if (smartSortModal && !smartSortModal.classList.contains('hidden')) {
    hideSmartSortModal();
  } else {
    showSmartSortModal('hybrid');
  }
}

// --- SORT TOOLBAR ---
function setupSortToolbar() {
  const sortToolbar = document.getElementById('sort-toolbar');
  const sortByCamelotBtn = document.getElementById('sort-by-camelot');
  const sortByBPMBtn = document.getElementById('sort-by-bpm');
  const sortByEnergyBtn = document.getElementById('sort-by-energy');
  const sortByPositionBtn = document.getElementById('sort-by-position');
  const sortDirectionBtn = document.getElementById('sort-direction');
  const saveOrderBtn = document.getElementById('save-sort-order-btn');

  if (!sortToolbar) return;

  // Apply non-destructive sort to current playlist (preserves saved track.position
  // so clicking "Position" restores the original order until saved explicitly).
  function applySort() {
    if (!activePlaylistSlug || !playlists[activePlaylistSlug]) return;

    const playlist = playlists[activePlaylistSlug];
    let sortedTracks = [...playlist.tracks];

    switch (currentSort) {
      case 'camelot':
        sortedTracks = sortByCamelotSorter(sortedTracks, sortAscending);
        break;
      case 'bpm':
        sortedTracks = sortByBPMSorter(sortedTracks, sortAscending);
        break;
      case 'energy':
        sortedTracks = sortByEnergySorter(sortedTracks, sortAscending);
        break;
      case 'position':
      default:
        sortedTracks = sortByPositionSorter(sortedTracks, sortAscending);
        break;
    }

    playlist.tracks = sortedTracks;
    playlistTracks = sortedTracks;

    renderTracks(sortedTracks);
    updateSortToolbarUI();
  }

  async function saveSortedOrder() {
    if (!activePlaylistSlug || !playlists[activePlaylistSlug]) return;
    const playlist = playlists[activePlaylistSlug];
    const orderedTracks = playlist.tracks || [];
    if (orderedTracks.length === 0) return;

    const label = saveOrderBtn?.querySelector('span');
    try {
      if (saveOrderBtn) saveOrderBtn.disabled = true;
      if (label) label.textContent = 'Enregistrement…';

      await persistTrackOrder(playlist, orderedTracks);

      currentSort = 'position';
      sortAscending = true;
      updateSortToolbarUI();
    } catch (error) {
      console.error('Sauvegarde de l’ordre des morceaux :', error);
      showNotificationModal({
        title: 'Enregistrement impossible',
        message: `L’ordre des morceaux n’a pas pu être enregistré (${escapeHTML(error.message || 'TRACK_REORDER_FAILED')}).`,
        showPreviewBtn: false
      });
    } finally {
      if (saveOrderBtn) saveOrderBtn.disabled = false;
      if (label) label.textContent = "Enregistrer l'ordre";
    }
  }

  // Event listeners
  if (sortByCamelotBtn) {
    sortByCamelotBtn.onclick = () => {
      currentSort = 'camelot';
      updateSortToolbarUI();
      applySort();
    };
  }

  if (sortByBPMBtn) {
    sortByBPMBtn.onclick = () => {
      currentSort = 'bpm';
      updateSortToolbarUI();
      applySort();
    };
  }

  if (sortByEnergyBtn) {
    sortByEnergyBtn.onclick = () => {
      currentSort = 'energy';
      updateSortToolbarUI();
      applySort();
    };
  }

  if (sortByPositionBtn) {
    sortByPositionBtn.onclick = () => {
      currentSort = 'position';
      sortAscending = true;
      updateSortToolbarUI();
      applySort();
    };
  }

  if (sortDirectionBtn) {
    sortDirectionBtn.onclick = () => {
      sortAscending = !sortAscending;
      updateSortToolbarUI();
      applySort();
    };
  }

  if (saveOrderBtn) {
    saveOrderBtn.onclick = () => saveSortedOrder();
  }

  // Add Smart Sort button (guarded against duplicate injection)
  if (!document.getElementById('smart-sort-btn')) {
    const smartSortBtn = document.createElement('button');
    smartSortBtn.type = 'button';
    smartSortBtn.id = 'smart-sort-btn';
    smartSortBtn.className = 'sort-btn';
    smartSortBtn.innerHTML = `
      <svg class="sort-btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M3 17l6-6 4 4 8-8"></path>
        <polyline points="17 7 21 7 21 11"></polyline>
      </svg>
      <span>Smart Sort</span>`;
    smartSortBtn.title = 'Réorganiser automatiquement avec BPM, Camelot et Énergie';
    smartSortBtn.onclick = () => toggleSmartSortModal();
    sortToolbar.appendChild(smartSortBtn);
  }

  // Add Surprise Me button next to Smart Sort
  if (!document.getElementById('surprise-me-toolbar-btn')) {
    const surpriseBtn = document.createElement('button');
    surpriseBtn.type = 'button';
    surpriseBtn.id = 'surprise-me-toolbar-btn';
    surpriseBtn.className = 'sort-btn surprise-btn';
    surpriseBtn.innerHTML = `
      <svg class="sort-btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <polyline points="16 3 21 3 21 8"></polyline>
        <line x1="4" y1="20" x2="21" y2="3"></line>
        <polyline points="21 16 21 21 16 21"></polyline>
        <line x1="15" y1="15" x2="21" y2="21"></line>
        <line x1="4" y1="4" x2="9" y2="9"></line>
      </svg>
      <span>Surprise</span>`;
    surpriseBtn.title = 'Choisir une stratégie au hasard et prévisualiser';
    surpriseBtn.onclick = () => surpriseMeAndOpen();
    sortToolbar.appendChild(surpriseBtn);
  }

  updateSortToolbarUI();
}

/**
 * Surprise Me from toolbar - Pick random strategy and open modal with it selected
 */
function surpriseMeAndOpen() {
  const options = getSmartSortOptions();
  const randomOption = options[Math.floor(Math.random() * options.length)];
  showSmartSortModal(randomOption.id);

  const labelEl = document.querySelector('#surprise-me-btn .btn-surprise-label');
  if (labelEl) {
    labelEl.textContent = randomOption.name;
    window.setTimeout(() => {
      if (labelEl && !isSurpriseAnimating) {
        labelEl.textContent = 'Surprise';
      }
    }, 2000);
  }
}

// Update track positions after an explicit save or drag-and-drop reorder
function updateTrackPositions(playlist) {
  if (!playlist || !playlist.tracks) return;
  playlist.tracks.forEach((track, index) => {
    track.position = index;
  });
}

// Track being dragged
let draggedTrackIndex = null;
let draggedTrackId = null;

// Setup drag and drop for a track card (initiated strictly from its drag handle
// so text selection inside comment editors and buttons is never hijacked).
function setupTrackDragAndDrop(card, index) {
  const trackId = card.dataset.trackId;
  const handle = card.querySelector('.track-drag-handle');

  if (handle) {
    const enableDrag = () => {
      card.draggable = true;
    };
    const disableDrag = () => {
      if (!card.classList.contains('dragging')) {
        card.draggable = false;
      }
    };
    handle.addEventListener('pointerdown', enableDrag);
    handle.addEventListener('mousedown', enableDrag);
    handle.addEventListener('pointerup', disableDrag);
    handle.addEventListener('mouseup', disableDrag);
  }

  card.addEventListener('dragstart', (e) => {
    if (!card.draggable || e.target.closest('textarea, input, a, button:not(.track-drag-handle), .comment-editor-wrapper')) {
      e.preventDefault();
      card.draggable = false;
      return;
    }
    draggedTrackIndex = index;
    draggedTrackId = trackId;
    e.dataTransfer.setData('text/plain', trackId);
    e.dataTransfer.effectAllowed = 'move';
    card.classList.add('dragging');
  });

  card.addEventListener('dragend', () => {
    card.classList.remove('dragging');
    card.draggable = false;
    tracksGrid.querySelectorAll('.song-card.drag-over').forEach(el => el.classList.remove('drag-over'));
    draggedTrackIndex = null;
    draggedTrackId = null;
  });

  card.addEventListener('dragover', (e) => {
    if (draggedTrackIndex === null) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    card.classList.add('drag-over');
  });

  card.addEventListener('dragleave', (e) => {
    if (e.relatedTarget && card.contains(e.relatedTarget)) return;
    card.classList.remove('drag-over');
  });

  card.addEventListener('drop', (e) => {
    e.preventDefault();
    card.classList.remove('drag-over');

    if (draggedTrackIndex === null || !draggedTrackId || draggedTrackIndex === index) return;

    const fromIndex = draggedTrackIndex;
    draggedTrackIndex = null;
    draggedTrackId = null;
    void reorderTracksByDrag(fromIndex, index);
  });
}

// Reorder tracks after drag and drop and persist to Supabase / localStorage
async function reorderTracksByDrag(fromIndex, toIndex) {
  if (!activePlaylistSlug || !playlists[activePlaylistSlug]) return;

  const playlist = playlists[activePlaylistSlug];
  if (
    !Array.isArray(playlist.tracks) ||
    fromIndex === null ||
    toIndex === null ||
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= playlist.tracks.length ||
    toIndex >= playlist.tracks.length
  ) {
    return;
  }

  const previousTracks = [...playlist.tracks];
  const previousPositions = previousTracks.map(track => track.position);
  const tracks = [...playlist.tracks];

  const [moved] = tracks.splice(fromIndex, 1);
  tracks.splice(toIndex, 0, moved);

  playlist.tracks = tracks;
  playlistTracks = tracks;
  updateTrackPositions(playlist);

  currentSort = 'position';
  sortAscending = true;
  updateSortToolbarUI();
  renderTracks(playlist.tracks);

  try {
    if (isSupabaseConfigured) {
      const updated = await saveTracksOrder(playlist, playlist.tracks);
      if (updated?.revision) playlist._revision = updated.revision;
    }
    savePlaylistsData();
  } catch (error) {
    console.error('Persistance du réordonnancement des morceaux :', error);
    previousTracks.forEach((track, idx) => {
      track.position = previousPositions[idx];
    });
    playlist.tracks = previousTracks;
    playlistTracks = previousTracks;
    renderTracks(playlist.tracks);
    updateSortToolbarUI();
    showNotificationModal({
      title: 'Réordonnancement impossible',
      message: `Le nouvel ordre n’a pas pu être enregistré en base (${escapeHTML(error.message || 'TRACK_REORDER_FAILED')}). L’ordre précédent a été rétabli.`,
      showPreviewBtn: false
    });
  }
}

// --- TOGGLE DE VUE (CARTES / LISTE) ---
function setupViewModeToggle() {
  // Vue Détail Morceaux
  const gridBtn = document.getElementById('view-mode-grid');
  const listBtn = document.getElementById('view-mode-list');
  const tracksGrid = document.getElementById('tracks-grid');

  if (gridBtn && listBtn && tracksGrid) {
    function setTrackViewMode(mode) {
      currentViewMode = mode;
      localStorage.setItem('melomanie_track_view_mode', mode);

      if (mode === 'list') {
        tracksGrid.classList.add('list-view');
        listBtn.classList.add('active');
        gridBtn.classList.remove('active');
      } else {
        tracksGrid.classList.remove('list-view');
        gridBtn.classList.add('active');
        listBtn.classList.remove('active');
      }
    }

    gridBtn.onclick = () => setTrackViewMode('grid');
    listBtn.onclick = () => setTrackViewMode('list');
    setTrackViewMode(currentViewMode);
  }

  // Vue Catalogue Playlists
  const catalogGridBtn = document.getElementById('catalog-view-mode-grid');
  const catalogListBtn = document.getElementById('catalog-view-mode-list');
  const catalogGrid = document.getElementById('catalog-grid');

  if (catalogGridBtn && catalogListBtn && catalogGrid) {
    const savedCatalogView = localStorage.getItem('melomanie_catalog_view_mode') || 'grid';
    function setCatalogViewMode(mode) {
      localStorage.setItem('melomanie_catalog_view_mode', mode);
      if (mode === 'list') {
        catalogGrid.classList.add('list-view');
        catalogListBtn.classList.add('active');
        catalogGridBtn.classList.remove('active');
      } else {
        catalogGrid.classList.remove('list-view');
        catalogGridBtn.classList.add('active');
        catalogListBtn.classList.remove('active');
      }
    }

    catalogGridBtn.onclick = () => setCatalogViewMode('grid');
    catalogListBtn.onclick = () => setCatalogViewMode('list');
    setCatalogViewMode(savedCatalogView);
  }
}

// --- MODALE DE RÉORGANISATION DES PLAYLISTS ---
let tempReorderSlugs = [];

function setupReorderModal() {
  const reorderBtn = document.getElementById('reorder-btn');
  const reorderModal = document.getElementById('reorder-modal');
  const closeBtn = document.getElementById('close-reorder-modal');
  const saveBtn = document.getElementById('save-reorder-btn');

  if (!reorderBtn || !reorderModal) return;

  reorderBtn.onclick = () => openReorderModal();
  if (closeBtn) closeBtn.onclick = () => reorderModal.classList.add('hidden');
  if (saveBtn) saveBtn.onclick = () => saveReorder();
}

function openReorderModal() {
  const reorderModal = document.getElementById('reorder-modal');
  tempReorderSlugs = getSortedPlaylistSlugs(playlists);
  renderReorderList();
  if (reorderModal) reorderModal.classList.remove('hidden');
}

function moveReorderItem(index, direction) {
  const newIndex = index + direction;
  if (newIndex < 0 || newIndex >= tempReorderSlugs.length) return;
  const temp = tempReorderSlugs[index];
  tempReorderSlugs[index] = tempReorderSlugs[newIndex];
  tempReorderSlugs[newIndex] = temp;
  renderReorderList();
}

function renderReorderList() {
  const container = document.getElementById('reorder-list-container');
  if (!container) return;

  container.innerHTML = tempReorderSlugs.map((slug, idx) => {
    const pl = playlists[slug];
    const trackCount = pl && pl.tracks ? pl.tracks.length : 0;
    const isFirst = idx === 0;
    const isLast = idx === tempReorderSlugs.length - 1;
    const name = pl ? pl.name : slug;

    return `
      <div class="reorder-item">
        <div class="reorder-item-title">
          <span>${idx + 1}.</span>
          <span>${name}</span>
          <span class="reorder-item-badge">(${trackCount} morceaux)</span>
        </div>
        <div class="reorder-btn-group">
          <button class="reorder-action-btn up-btn" data-idx="${idx}" ${isFirst ? 'disabled' : ''} title="Monter">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"></polyline></svg>
          </button>
          <button class="reorder-action-btn down-btn" data-idx="${idx}" ${isLast ? 'disabled' : ''} title="Descendre">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
        </div>
      </div>
    `;
  }).join('');

  container.querySelectorAll('.up-btn').forEach(btn => {
    btn.onclick = () => moveReorderItem(parseInt(btn.getAttribute('data-idx')), -1);
  });

  container.querySelectorAll('.down-btn').forEach(btn => {
    btn.onclick = () => moveReorderItem(parseInt(btn.getAttribute('data-idx')), 1);
  });
}

async function saveReorder() {
  tempReorderSlugs.forEach((slug, idx) => {
    if (playlists[slug]) {
      playlists[slug].order = idx + 1;
    }
  });

  if (isSupabaseConfigured) {
    await savePlaylistOrder(tempReorderSlugs.map(slug => playlists[slug]));
    playlists = await loadStudioPlaylists();
  }
  savePlaylistsData();
  populatePlaylistSelector();
  const reorderModal = document.getElementById('reorder-modal');
  if (reorderModal) reorderModal.classList.add('hidden');

  if (!isSupabaseConfigured) {
    try {
      await fetch('/api/export-site', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(playlists)
      });
    } catch (e) {
      console.warn("Mise à jour SSG locale :", e);
    }
  }
}

// --- VUE CATALOGUE GLOBALE ---
function showCatalogView() {
  const singleView = document.getElementById('single-playlist-view');
  const catalogView = document.getElementById('catalog-view');
  if (!singleView || !catalogView) return;

  singleView.classList.add('hidden');
  catalogView.classList.remove('hidden');
  if (playlistSelect) playlistSelect.value = 'all';
  renderCatalogGrid();
}

function showSinglePlaylistView(slug) {
  const singleView = document.getElementById('single-playlist-view');
  const catalogView = document.getElementById('catalog-view');
  if (!singleView || !catalogView) return;

  catalogView.classList.add('hidden');
  singleView.classList.remove('hidden');
  
  if (slug) {
    switchPlaylist(slug);
  }
}

function getPlaylistCoverImage(pl) {
  if (!pl) return '';
  if (pl.coverImage) return pl.coverImage;
  if (pl.image) return pl.image;
  if (Array.isArray(pl.tracks) && pl.tracks.length > 0 && pl.tracks[0].image) return pl.tracks[0].image;
  return '';
}

function renderCatalogGrid() {
  const grid = document.getElementById('catalog-grid');
  if (!grid) return;

  const sortedSlugs = getSortedPlaylistSlugs(playlists);

  if (sortedSlugs.length === 0) {
    grid.innerHTML = `
      <div class="empty-state double-bezel-shell" style="grid-column: 1 / -1;">
        <div class="double-bezel-core empty-state-inner">
          <h3 class="empty-state-title">Aucune playlist disponible</h3>
          <p class="empty-state-desc">Importez une playlist Spotify depuis la barre d'en-tête pour commencer.</p>
        </div>
      </div>
    `;
    return;
  }

  grid.innerHTML = sortedSlugs.map((slug, idx) => {
    const pl = playlists[slug];
    const trackCount = pl && pl.tracks ? pl.tracks.length : 0;
    const desc = pl && pl.description ? pl.description.trim() : '';
    const isFirst = idx === 0;
    const isLast = idx === sortedSlugs.length - 1;
    const name = pl ? pl.name : slug;
    const coverUrl = getPlaylistCoverImage(pl);

    const playBtnHTML = trackCount
      ? `<button type="button" class="playlist-play-btn" data-slug="${slug}" title="Écouter cette playlist" aria-label="Écouter la playlist ${escapeHTML(name)}">
            <span class="playlist-play-icon"><svg viewBox="0 0 24 24" fill="currentColor"><polygon points="6 3 20 12 6 21 6 3"/></svg></span>
            <span class="playlist-pause-icon"><svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg></span>
          </button>`
      : '';

    const coverInner = coverUrl
      ? `<img src="${coverUrl}" alt="${escapeHTML(name)}" class="catalog-card-cover-img" loading="lazy">`
      : `<div class="catalog-card-cover-placeholder"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="width:32px;height:32px;"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg></div>`;

    const coverHTML = `<div class="catalog-card-cover-wrapper">${coverInner}${playBtnHTML}</div>`;

    return `
      <div class="catalog-card" data-slug="${slug}">
        ${coverHTML}
        <div class="catalog-card-body">
          <div>
            <div class="catalog-card-header">
              <h2 class="catalog-card-title">${escapeHTML(name)}</h2>
              <span class="catalog-card-badge">${trackCount} morceaux</span>
            </div>
            ${desc ? `<p class="catalog-card-desc">${escapeHTML(desc)}</p>` : ''}
          </div>
          <div class="catalog-card-footer">
            <div class="catalog-card-actions">
              <button class="nav-action-pill highlight open-playlist-btn" data-slug="${slug}" title="Ouvrir la playlist">
                <span>Ouvrir</span>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:12px;height:12px;margin-left:2px;"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
              </button>
              <button class="reorder-action-btn move-up-btn" data-slug="${slug}" data-idx="${idx}" ${isFirst ? 'disabled' : ''} title="Monter">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"></polyline></svg>
              </button>
              <button class="reorder-action-btn move-down-btn" data-slug="${slug}" data-idx="${idx}" ${isLast ? 'disabled' : ''} title="Descendre">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
              </button>
            </div>
            <button class="icon-btn-subtle delete-playlist-btn" data-slug="${slug}" title="Supprimer la playlist">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            </button>
          </div>
        </div>
      </div>
    `;
  }).join('');

  // Toute la carte ouvre la playlist, comme sur le site public. Les boutons
  // qu'elle contient (écouter, monter, descendre, supprimer) gardent la main.
  grid.querySelectorAll('.catalog-card').forEach(card => {
    card.onclick = (e) => {
      if (e.target.closest('button, a')) return;
      const slug = card.getAttribute('data-slug');
      if (slug) showSinglePlaylistView(slug);
    };
  });

  // Écoute directe d'une playlist depuis sa pochette, sans quitter le catalogue.
  grid.querySelectorAll('.playlist-play-btn').forEach(btn => {
    btn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const pl = playlists[btn.getAttribute('data-slug')];
      if (!pl || !Array.isArray(pl.tracks) || pl.tracks.length === 0) return;

      // Déjà en cours sur cette playlist : le bouton fait pause / reprise.
      if (currentPlayingTrack && pl.tracks.some(t => t.id === currentPlayingTrack.id)) {
        handlePlayClick(currentPlayingTrack);
        return;
      }

      playlistTracks = pl.tracks;
      handlePlayClick(pl.tracks[0]);
    };
  });

  // Binder les événements sur les boutons des cartes
  grid.querySelectorAll('.open-playlist-btn').forEach(btn => {
    btn.onclick = () => showSinglePlaylistView(btn.getAttribute('data-slug'));
  });

  grid.querySelectorAll('.move-up-btn').forEach(btn => {
    btn.onclick = () => moveCatalogPlaylistOrder(parseInt(btn.getAttribute('data-idx')), -1);
  });

  grid.querySelectorAll('.move-down-btn').forEach(btn => {
    btn.onclick = () => moveCatalogPlaylistOrder(parseInt(btn.getAttribute('data-idx')), 1);
  });

  grid.querySelectorAll('.delete-playlist-btn').forEach(btn => {
    btn.onclick = () => deleteCatalogPlaylist(btn.getAttribute('data-slug'));
  });
}

async function moveCatalogPlaylistOrder(index, direction) {
  const sortedSlugs = getSortedPlaylistSlugs(playlists);
  const newIndex = index + direction;
  if (newIndex < 0 || newIndex >= sortedSlugs.length) return;

  const temp = sortedSlugs[index];
  sortedSlugs[index] = sortedSlugs[newIndex];
  sortedSlugs[newIndex] = temp;

  sortedSlugs.forEach((slug, idx) => {
    if (playlists[slug]) {
      playlists[slug].order = idx + 1;
    }
  });

  if (isSupabaseConfigured) {
    await savePlaylistOrder(sortedSlugs.map(slug => playlists[slug]));
    playlists = await loadStudioPlaylists();
  }
  savePlaylistsData();
  populatePlaylistSelector();
  renderCatalogGrid();

  if (!isSupabaseConfigured) {
    try {
      await fetch('/api/export-site', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(playlists)
      });
    } catch (e) {
      console.warn("Mise à jour SSG :", e);
    }
  }
}

async function deleteCatalogPlaylist(slug) {
  const pl = playlists[slug];
  if (!pl) return;
  if (confirm(`Voulez-vous vraiment supprimer la playlist "${pl.name}" ?`)) {
    if (isSupabaseConfigured) await archivePlaylist(pl);
    delete playlists[slug];
    savePlaylistsData();
    const sortedSlugs = getSortedPlaylistSlugs(playlists);
    if (activePlaylistSlug === slug) {
      activePlaylistSlug = sortedSlugs.length > 0 ? sortedSlugs[0] : '';
    }
    populatePlaylistSelector();
    renderCatalogGrid();
  }
}

// Démarrer au chargement
window.addEventListener('DOMContentLoaded', init);
