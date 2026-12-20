// Library Module
// Database-backed program management: Programme -> ordered Partie / Chant entries

const paroisseFilter = document.getElementById('library-paroisse-filter');
const searchInput = document.getElementById('library-search-input');
const libraryBody = document.getElementById('library-body');
const statusElement = document.getElementById('library-status');
const countElement = document.getElementById('library-count');
const createButton = document.getElementById('library-create-program');
const deleteButton = document.getElementById('library-delete');
const partiesButton = document.getElementById('library-manage-parties');
const partieCategoriesButton = document.getElementById('library-manage-partie-categories');
const refreshButton = document.getElementById('library-refresh');

const partiesDialog = document.getElementById('parties-dialog');
const partieCreateForm = document.getElementById('partie-create-form');
const partiesList = document.getElementById('parties-list');

const partieCategoriesDialog = document.getElementById('partie-categories-dialog');
const partieCategoriesListEl = document.getElementById('partie-categories-list');
const partieCategoriesSaveButton = document.getElementById('partie-categories-save');

const WEBAPP_CONFIG = window.WEBAPP_CONFIG || {};
const BASE_URL = WEBAPP_CONFIG.BASE_URL || '';
const PROGRAMME_API = WEBAPP_CONFIG.PROGRAMME_API || `${BASE_URL}webapp/api/programme.php`;
const LOCAL_PROGRAMME_API = './api/programme.php';
const TABLE_COLUMN_COUNT = 5;

let programmes = [];
let paroisses = [];
let selectedProgrammeId = null;
let searchTerm = '';
let searchDebounceTimer = null;
let partieCategoriesPickers = [];

function setStatus(message, isError = false) {
  statusElement.textContent = message;
  statusElement.classList.toggle('is-error', isError);
}

function formatDate(value) {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) {
    return value || '-';
  }
  return date.toLocaleDateString('fr-FR');
}

async function callApi(endpoints, action, params = {}, method = 'GET') {
  const errors = [];

  for (let index = 0; index < endpoints.length; index += 1) {
    const baseUrl = endpoints[index];
    const isLast = index === endpoints.length - 1;

    try {
      let response;

      if (method === 'POST') {
        const body = new FormData();
        body.append('action', action);
        Object.entries(params).forEach(([key, value]) => {
          if (value !== null && value !== undefined && value !== '') {
            body.append(key, value);
          }
        });
        response = await fetch(baseUrl, { method: 'POST', body, credentials: 'include' });
      } else {
        const query = new URLSearchParams({ action, ...params }).toString();
        response = await fetch(`${baseUrl}?${query}`, { credentials: 'include' });
      }

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        if (!isLast && (response.status === 404 || response.status >= 500)) {
          errors.push(`HTTP ${response.status} on ${baseUrl}`);
          continue;
        }
        throw new Error((payload && payload.message) || `HTTP ${response.status}`);
      }

      if (!payload || !payload.success) {
        throw new Error((payload && payload.message) || 'Erreur API');
      }

      return payload;
    } catch (error) {
      if (!isLast) {
        errors.push(`${baseUrl}: ${error.message}`);
        continue;
      }
      throw error;
    }
  }

  throw new Error(errors.join(' | ') || 'API inaccessible');
}

const programmeApi = (action, params, method) => callApi([LOCAL_PROGRAMME_API, PROGRAMME_API], action, params, method);

function getSelectedProgramme() {
  return programmes.find((programme) => programme.id === selectedProgrammeId) || null;
}

function openProgrammeInfo(programme) {
  const url = `./informations.php?programmeId=${encodeURIComponent(programme.id)}`;
  const title = [formatDate(programme.date), programme.lieu, programme.occasion].filter(Boolean).join(' - ');

  if (window.parent && window.parent !== window) {
    window.parent.postMessage({ type: 'openMesseInfoModal', item: { url, title } }, '*');
    return;
  }

  window.open(url, '_blank', 'noopener,noreferrer');
}

function updateActionButtons() {
  const selected = getSelectedProgramme();
  deleteButton.disabled = !selected;
}

function createCell(text) {
  const cell = document.createElement('td');
  cell.textContent = text;
  return cell;
}

function renderParoisseOptions() {
  const previous = paroisseFilter.value;
  paroisseFilter.innerHTML = '';

  const allOption = document.createElement('option');
  allOption.value = '';
  allOption.textContent = 'Toutes les paroisses';
  paroisseFilter.appendChild(allOption);

  paroisses.forEach((paroisse) => {
    const option = document.createElement('option');
    option.value = paroisse;
    option.textContent = paroisse;
    paroisseFilter.appendChild(option);
  });

  paroisseFilter.value = paroisses.includes(previous) ? previous : '';
}

function renderProgrammes() {
  libraryBody.innerHTML = '';

  if (!programmes.length) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = TABLE_COLUMN_COUNT;
    cell.className = 'empty-cell';
    cell.textContent = 'Aucun programme.';
    row.appendChild(cell);
    libraryBody.appendChild(row);
    countElement.textContent = '0 programme';
    return;
  }

  programmes.forEach((programme) => {
    const row = document.createElement('tr');
    row.classList.toggle('is-selected', programme.id === selectedProgrammeId);
    row.addEventListener('click', () => {
      selectedProgrammeId = programme.id;
      renderProgrammes();
      updateActionButtons();
      openProgrammeInfo(programme);
    });

    row.appendChild(createCell(formatDate(programme.date)));
    row.appendChild(createCell(programme.lieu || '-'));
    row.appendChild(createCell(programme.occasion || '-'));
    row.appendChild(createCell(programme.paroisse || '-'));
    const textCount = Number(programme.texteCount || 0);
    const programmeCountLabel = `${programme.partieCount} partie(s), ${programme.chantCount} chant(s)`
      + (textCount ? `, ${textCount} texte(s)` : '');
    row.appendChild(createCell(programmeCountLabel));

    libraryBody.appendChild(row);
  });

  countElement.textContent = `${programmes.length} programme${programmes.length > 1 ? 's' : ''}`;
}

async function loadProgrammes() {
  setStatus('Chargement de la bibliotheque...');

  try {
    const payload = await programmeApi('list', {
      paroisse: paroisseFilter.value,
      q: searchTerm,
    });

    programmes = payload.programmes || [];
    paroisses = payload.paroisses || [];

    if (!programmes.some((programme) => programme.id === selectedProgrammeId)) {
      selectedProgrammeId = null;
    }

    renderParoisseOptions();
    renderProgrammes();
    updateActionButtons();
    setStatus(`${programmes.length} programme(s) charge(s).`);
  } catch (error) {
    setStatus(error.message, true);
  }
}

async function refreshPartiesList() {
  try {
    const payload = await programmeApi('parties');
    const parties = payload.parties || [];
    partiesList.innerHTML = '';

    parties.forEach((partie) => {
      const item = document.createElement('li');
      const labels = [];
      if (partie.reponse) labels.push('Réponse');
      if (partie.lecture) labels.push('Lecture');
      item.textContent = partie.nom + (labels.length ? ' — ' + labels.join(' / ') : '');

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn btn-danger';
      remove.textContent = 'Supprimer';
      remove.addEventListener('click', async () => {
        if (!window.confirm(`Supprimer la partie "${partie.nom}" ?`)) {
          return;
        }
        try {
          await programmeApi('partie_delete', { id: partie.id }, 'POST');
          await refreshPartiesList();
          await loadProgrammes();
        } catch (error) {
          setStatus(error.message, true);
        }
      });

      item.appendChild(remove);
      partiesList.appendChild(item);
    });
  } catch (error) {
    setStatus(error.message, true);
  }
}

partieCreateForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  try {
    await programmeApi('partie_save', {
      nom: partieCreateForm.elements.nom.value.trim(),
      reponse: partieCreateForm.elements.reponse.checked ? '1' : '0',
      lecture: partieCreateForm.elements.lecture.checked ? '1' : '0'
    }, 'POST');
    partieCreateForm.reset();
    await refreshPartiesList();
  } catch (error) {
    setStatus(error.message, true);
  }
});

document.querySelectorAll('[data-close-dialog]').forEach((button) => {
  button.addEventListener('click', () => {
    button.closest('dialog').close();
  });
});

createButton.addEventListener('click', () => {
  const url = './create.php';

  if (window.parent && window.parent !== window) {
    window.parent.postMessage({ type: 'openMesseInfoModal', item: { url, title: 'Nouveau programme' } }, '*');
    return;
  }

  window.open(url, '_blank', 'noopener,noreferrer');
});

deleteButton.addEventListener('click', async () => {
  const programme = getSelectedProgramme();
  if (!programme) {
    return;
  }

  if (!window.confirm(`Supprimer le programme du ${formatDate(programme.date)} ?`)) {
    return;
  }

  try {
    await programmeApi('programme_delete', { id: programme.id }, 'POST');
    selectedProgrammeId = null;
    await loadProgrammes();
  } catch (error) {
    setStatus(error.message, true);
  }
});

partiesButton.addEventListener('click', async () => {
  await refreshPartiesList();
  partiesDialog.showModal();
});

/**
 * Chip-based picker showing only the selected categories, with a search box to add more.
 */
function createCategoriePicker(categories, initialSelectedIds) {
  const wrapper = document.createElement('div');
  wrapper.className = 'categorie-picker';

  const chips = document.createElement('div');
  chips.className = 'categorie-picker-chips';

  const search = document.createElement('input');
  search.type = 'text';
  search.className = 'categorie-picker-search';
  search.placeholder = 'Rechercher une categorie...';
  search.autocomplete = 'off';

  const suggestions = document.createElement('div');
  suggestions.className = 'categorie-picker-suggestions';
  suggestions.hidden = true;

  wrapper.appendChild(chips);
  wrapper.appendChild(search);
  wrapper.appendChild(suggestions);

  let selected = categories.filter((categorie) => initialSelectedIds.includes(categorie.id));

  function renderChips() {
    chips.innerHTML = '';
    selected.forEach((categorie) => {
      const chip = document.createElement('span');
      chip.className = 'categorie-picker-chip';

      const label = document.createElement('span');
      label.textContent = categorie.nom;
      chip.appendChild(label);

      const removeButton = document.createElement('button');
      removeButton.type = 'button';
      removeButton.className = 'categorie-picker-chip-remove';
      removeButton.textContent = '\u00d7';
      removeButton.setAttribute('aria-label', `Retirer ${categorie.nom}`);
      removeButton.addEventListener('click', () => {
        selected = selected.filter((existing) => existing.id !== categorie.id);
        renderChips();
      });
      chip.appendChild(removeButton);

      chips.appendChild(chip);
    });
  }

  function hideSuggestions() {
    suggestions.hidden = true;
    suggestions.innerHTML = '';
  }

  function renderSuggestions() {
    const filter = search.value.trim().toLowerCase();
    const matches = categories.filter((categorie) => {
      const isSelected = selected.some((existing) => existing.id === categorie.id);
      return !isSelected && (!filter || categorie.nom.toLowerCase().includes(filter));
    });

    suggestions.innerHTML = '';
    matches.forEach((categorie) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'categorie-picker-suggestion';
      item.textContent = categorie.nom;
      item.addEventListener('click', () => {
        selected.push(categorie);
        renderChips();
        search.value = '';
        hideSuggestions();
        search.focus();
      });
      suggestions.appendChild(item);
    });

    suggestions.hidden = suggestions.children.length === 0;
  }

  search.addEventListener('input', renderSuggestions);
  search.addEventListener('focus', renderSuggestions);
  search.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      hideSuggestions();
    }
  });

  document.addEventListener('click', (event) => {
    if (!wrapper.contains(event.target)) {
      hideSuggestions();
    }
  });

  renderChips();

  return {
    element: wrapper,
    getSelectedIds: () => selected.map((categorie) => categorie.id),
  };
}

async function loadPartieCategories() {
  try {
    const payload = await programmeApi('partie_categories');
    const parties = payload.parties || [];
    const categories = payload.categories || [];
    partieCategoriesListEl.innerHTML = '';
    partieCategoriesPickers = [];

    if (!parties.length) {
      partieCategoriesListEl.innerHTML = '<p class="hint">Aucune partie enregistree.</p>';
      return;
    }

    parties.forEach((partie) => {
      const row = document.createElement('div');
      row.className = 'partie-categories-row';

      const label = document.createElement('strong');
      label.textContent = partie.nom;
      row.appendChild(label);

      const picker = createCategoriePicker(categories, partie.categorieIds || []);
      row.appendChild(picker.element);
      partieCategoriesListEl.appendChild(row);
      partieCategoriesPickers.push({ partieId: partie.id, picker });
    });
  } catch (error) {
    setStatus(error.message, true);
  }
}

partieCategoriesSaveButton.addEventListener('click', async () => {
  const mapping = {};

  partieCategoriesPickers.forEach(({ partieId, picker }) => {
    mapping[partieId] = picker.getSelectedIds();
  });

  try {
    await programmeApi('partie_categories_save', { mapping: JSON.stringify(mapping) }, 'POST');
    partieCategoriesDialog.close();
  } catch (error) {
    setStatus(error.message, true);
  }
});

partieCategoriesButton.addEventListener('click', async () => {
  await loadPartieCategories();
  partieCategoriesDialog.showModal();
});

refreshButton.addEventListener('click', () => loadProgrammes());

paroisseFilter.addEventListener('change', () => loadProgrammes());

searchInput.addEventListener('input', () => {
  if (searchDebounceTimer) {
    clearTimeout(searchDebounceTimer);
  }

  searchDebounceTimer = setTimeout(() => {
    searchTerm = searchInput.value.trim();
    loadProgrammes();
  }, 250);
});

loadProgrammes();
