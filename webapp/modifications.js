chant_modified = null;
var hasUnsavedChanges = false;
var aelfRequestId = 0;

window.addEventListener('beforeunload', function(e) {
    if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = '';
        return '';
    }
});

function markAsChanged() {
    hasUnsavedChanges = true;
}

function aelfHtmlToText(html) {
    return String(html || '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n\n')
        .replace(/<[^>]+>/g, '')
        .replace(/\u00a0/g, ' ')
        .trim();
}

function buildAelfReadingText(lecture) {
    var parts = [];
    if (lecture.intro_lue) {
        parts.push(aelfHtmlToText(lecture.intro_lue) + (lecture.ref ? ' (' + lecture.ref + ')' : ''));
    } else if (lecture.ref) {
        parts.push(lecture.ref);
    }
    if (lecture.refrain_psalmique) {
        parts.push(aelfHtmlToText(lecture.refrain_psalmique));
    }
    parts.push(aelfHtmlToText(lecture.contenu));
    return parts.join('\n\n');
}

function removeExistingAelfChant(container, type) {
    if (!container) {
        return;
    }
    var existing = container.querySelector('[data-aelf-reading="' + type + '"]');
    if (existing) {
        existing.remove();
    }
}

// Distinguishes AELF reading text from regular chant titles (different font, smaller, honors line breaks, bold first line).
function markAelfReadingHeading(heading) {
    if (!heading) {
        return;
    }
    heading.classList.add('aelf-reading-text');
    heading.style.whiteSpace = 'pre-line';

    var lines = heading.textContent.split('\n');
    var firstLine = lines.shift();
    heading.textContent = '';
    var strong = document.createElement('strong');
    strong.textContent = firstLine;
    heading.appendChild(strong);
    if (lines.length) {
        heading.appendChild(document.createTextNode('\n' + lines.join('\n')));
    }
}

// Appends (or replaces a previous) reading as a text-only chant entry inside an existing section.
function appendAelfReadingChant(section, type, lecture) {
    if (!section) {
        return;
    }
    var container = document.getElementById('doc_' + section.id.slice(5));
    if (!container) {
        return;
    }

    removeExistingAelfChant(container, type);
    if (!lecture) {
        return;
    }

    container.insertAdjacentHTML('beforeend', add_chant({ name: buildAelfReadingText(lecture), path: 'null' }));

    var inserted = container.lastElementChild;
    if (inserted) {
        inserted.setAttribute('data-aelf-reading', type);
        markAelfReadingHeading(inserted.querySelector('.part-column h1'));
    }
}

// Adds (or replaces) an AELF reading as a real ProgrammeTexte entry.
function appendAelfReadingTexte(section, type, title, content) {
    if (!section) return;

    var sectionId = section.id.slice(5);
    var sectionContent = document.getElementById('doc_' + sectionId);
    if (!sectionContent) return;

    var existing = sectionContent.querySelector('[data-aelf-texte="' + type + '"]');
    if (existing) existing.remove();

    var textRows = sectionContent.querySelectorAll('[data-programme-texte]');
    for (var i = 0; i < textRows.length; i++) {
        var nameInput = textRows[i].querySelector('.programme-texte-name');
        var contentInput = textRows[i].querySelector('.programme-texte-content');
        if (nameInput && contentInput
            && nameInput.value.trim() === title.trim()
            && contentInput.value === content) {
            textRows[i].setAttribute('data-aelf-texte', type);
            return;
        }
    }

    var container = document.getElementById('list_' + sectionId);
    if (!container) {
        container = document.createElement('div');
        container.className = 'nice-form-group';
        container.id = 'list_' + sectionId;
        sectionContent.appendChild(container);
    }

    container.insertAdjacentHTML('beforeend', add_texte({
        name: title,
        contenu: content
    }));

    var inserted = container.lastElementChild;
    if (inserted) {
        inserted.setAttribute('data-aelf-texte', type);
        markAsChanged();
    }
}

function removeExistingAelfTextes() {
    document.querySelectorAll('[data-aelf-texte]').forEach(function(row) {
        row.remove();
    });
}

function removeExistingAelfSection(type) {
    var existingSection = document.querySelector('section[data-aelf-reading="' + type + '"]');
    if (!existingSection) {
        return;
    }
    var existingLink = document.getElementById('link_' + existingSection.id.slice(5));
    if (existingLink) {
        existingLink.remove();
    }
    existingSection.remove();
}

// Creates a brand new section (with a single text-only reading chant) just before/after a reference section.
function insertAelfSection(type, name, lecture, referenceSection, position) {
    removeExistingAelfSection(type);

    if (!lecture || !referenceSection) {
        return null;
    }

    var sectionHtml = add_section({ name: name }, add_chant({ name: buildAelfReadingText(lecture), path: 'null' }));
    var linkHtml = add_link_section(name);

    referenceSection.insertAdjacentHTML(position === 'before' ? 'beforebegin' : 'afterend', sectionHtml);
    var newSection = position === 'before' ? referenceSection.previousElementSibling : referenceSection.nextElementSibling;
    if (newSection) {
        newSection.setAttribute('data-aelf-reading', type);
        var chantRow = newSection.querySelector("div[id^='chant_']");
        if (chantRow) {
            chantRow.setAttribute('data-aelf-reading', type); // Needed so collectProgramChantsFromDom() also excludes it.
        }
        markAelfReadingHeading(newSection.querySelector("div[id^='chant_'] .part-column h1"));
    }

    var referenceLink = document.getElementById('link_' + referenceSection.id.slice(5));
    if (referenceLink) {
        referenceLink.insertAdjacentHTML(position === 'before' ? 'beforebegin' : 'afterend', linkHtml);
    }

    return newSection;
}

async function chargerLecturesAelf(markChanged) {
    if (markChanged === undefined) markChanged = true;

    var requestId = ++aelfRequestId;
    var dateField = document.getElementById('programme_date');
    if (!dateField || !dateField.value) {
        if (markChanged) alert('Choisissez une date pour charger les lectures AELF.');
        return;
    }
    var date = dateField.value;

    try {
        var response = await fetch('https://api.aelf.org/v1/messes/' + date + '/france');
        var payload = await response.json().catch(function() { return null; });
        if (requestId !== aelfRequestId || !document.getElementById('programme_aelf').checked || dateField.value !== date) return;
        if (!response.ok || !payload || !Array.isArray(payload.messes) || !payload.messes.length) {
            throw new Error('Lectures indisponibles pour cette date.');
        }

        var lectures = payload.messes[0].lectures || [];
        var byType = {
            lecture_1: lectures.find(function(l) { return l.type === 'lecture_1'; }),
            psaume: lectures.find(function(l) { return l.type === 'psaume'; })
                || lectures.find(function(l) { return l.type === 'cantique'; }),
            lecture_2: lectures.find(function(l) { return l.type === 'lecture_2'; }),
            evangile: lectures.find(function(l) { return l.type === 'evangile'; })
        };

        var readingsToInsert = [];
        document.querySelectorAll('section[id^="part_"]').forEach(function(section) {
            var container = section.querySelector('[id^="doc_"]');
            if (container) {
                ['lecture_1', 'psaume', 'lecture_2', 'evangile', 'psaume_reponse'].forEach(function(type) {
                    removeExistingAelfChant(container, type);
                });
            }

            var title = section.querySelector("h1[id^='h1_']");
            var name = title ? title.textContent.trim() : '';
            var normalized = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

            var isLecture = section.getAttribute('data-partie-lecture') === 'true';
            var isPsalmResponse = /reponse.*psaume/.test(normalized);

            var isNamedReading = /premiere lecture|deuxieme lecture|evangile|psaume/.test(normalized);
            if ((isLecture || isNamedReading) && !isPsalmResponse) {
                var lecture = null;
                var type = null;
                if (/premiere lecture/.test(normalized)) {
                    lecture = byType.lecture_1; type = 'lecture_1';
                } else if (/deuxieme lecture/.test(normalized)) {
                    lecture = byType.lecture_2; type = 'lecture_2';
                } else if (/evangile/.test(normalized)) {
                    lecture = byType.evangile; type = 'evangile';
                } else if (/psaume/.test(normalized)) {
                    lecture = byType.psaume; type = 'psaume';
                }
                if (lecture && type) {
                    readingsToInsert.push({ section: section, type: type, title: name, content: buildAelfReadingText(lecture) });
                }
            }

            if (isPsalmResponse && byType.psaume) {
                var responseText = aelfHtmlToText(byType.psaume.refrain_psalmique || byType.psaume.contenu || '');
                if (responseText) {
                    readingsToInsert.push({ section: section, type: 'psaume_reponse', title: 'Réponse au Psaume', content: responseText });
                }
            }
        });

        if (!readingsToInsert.length) {
            if (markChanged) alert('Aucune partie correspondant aux lectures AELF ne figure dans ce programme.');
            return;
        }
        if (markChanged) removeExistingAelfTextes();
        readingsToInsert.forEach(function(reading) {
            if (!markChanged && reading.section.querySelector('[data-aelf-texte="' + reading.type + '"]')) return;
            appendAelfReadingTexte(reading.section, reading.type, reading.title, reading.content);
        });
        if (markChanged) markAsChanged();
    } catch (error) {
        if (requestId === aelfRequestId && dateField.value === date && document.getElementById('programme_aelf').checked) {
            alert("Impossible de recuperer les lectures AELF : " + error.message);
        }
    }
}

document.addEventListener('DOMContentLoaded', function() {
    var aelfField = document.getElementById('programme_aelf');
    var dateField = document.getElementById('programme_date');

    if (aelfField) {
        aelfField.addEventListener('change', function() {
            if (aelfField.checked) {
                void chargerLecturesAelf();
            } else {
                aelfRequestId += 1;
                removeExistingAelfTextes();
                markAsChanged();
            }
        });
    }

    if (dateField) {
        dateField.addEventListener('change', function() {
            if (aelfField && aelfField.checked) {
                void chargerLecturesAelf();
            }
        });
    }
});

function updateProgrammeInformationFromForm() {
    var dateField = document.getElementById('programme_date');
    var lieuField = document.getElementById('programme_lieu');
    var occasionField = document.getElementById('programme_occasion');
    var paroisseField = document.getElementById('select_paroisse');
    var descriptionField = document.getElementById('programme_description');
    var aelfField = document.getElementById('programme_aelf');

    if (dateField) programme.date = dateField.value;
    if (lieuField) programme.lieu = lieuField.value.trim();
    if (occasionField) programme.occasion = occasionField.value.trim();
    if (paroisseField && paroisseField.value && !paroisseField.value.toLowerCase().startsWith('choisissez')) {
        programme.paroisse = paroisseField.value.trim();
    }
    if (descriptionField) programme.description = descriptionField.value;
    if (aelfField) programme.aelf = aelfField.checked;
}

function getProgrammeParoisseFromPath() {
    if (!window.programme || !programme.path_file) {
        return '';
    }

    var rawPath = String(programme.path_file);
    try {
        var parsedUrl = new URL(rawPath, window.location.href);
        var queryPath = parsedUrl.searchParams.get('path');
        if (queryPath) {
            rawPath = queryPath;
        }
    } catch (error) {
        // Use the raw path when it is not a complete URL.
    }

    for (var decodeAttempt = 0; decodeAttempt < 2; decodeAttempt++) {
        try {
            var decodedPath = decodeURIComponent(rawPath);
            if (decodedPath === rawPath) {
                break;
            }
            rawPath = decodedPath;
        } catch (error) {
            break;
        }
    }

    var normalizedPath = rawPath.replace(/\\/g, '/').replace(/[?#].*$/, '');
    var programmesMarker = normalizedPath.match(/(?:^|\/)(?:pdf\/)?programmes\//i);
    if (!programmesMarker) {
        return '';
    }

    var programmeRelativePath = normalizedPath.slice(programmesMarker.index + programmesMarker[0].length);
    return programmeRelativePath.split('/').filter(Boolean)[0] || '';
}

function initializeParoisseSelect() {
    var paroisseField = document.getElementById('select_paroisse');
    if (!paroisseField || !window.programme) {
        return;
    }

    var paroisse = getProgrammeParoisseFromPath() || String(programme.paroisse || '').trim();
    if (!paroisse) {
        return;
    }

    programme.paroisse = paroisse;
    var optionExists = Array.prototype.some.call(paroisseField.options, function(option) {
        return option.value.trim() === paroisse || option.textContent.trim() === paroisse;
    });

    if (optionExists) {
        paroisseField.value = paroisse;
    }
}

window.updateCurrentChantPath = updateCurrentChantPath;

var currentPreviewLabel = null;
var currentPreviewInput = null;
var currentPreviewContainer = null;
var currentPreviewChantName = null;
var currentPreviewChantEntry = null;
var pdfPathListenerAttached = false;

function normalizePdfPath(path) {
    if (!path) return "";
    var normalized = decodeURI(path).trim();
    if (normalized.startsWith("/pdf/")) {
        normalized = normalized.slice(5);
    }
    return normalized;
}

function buildChantDisplayNameFromPath(path) {
    var normalizedPath = normalizePdfPath(path);
    if (!normalizedPath) return "";

    var segments = normalizedPath.split("/");
    var fileName = segments[segments.length - 1] || "";
    if (!fileName) return "";

    return fileName.replace(/\.(pdf|PDF)$/i, "");
}

function updateCurrentChantPath(newPath, updatedUrl) {
    console.log('[pdf-debug] updateCurrentChantPath', { newPath: newPath, updatedUrl: updatedUrl, chantName: currentPreviewChantName, hasEntry: !!currentPreviewChantEntry });
    if (!newPath) return;

    if (currentPreviewLabel) {
        currentPreviewLabel.textContent = newPath;
    }

    if (currentPreviewInput) {
        currentPreviewInput.value = newPath;
    }

    if (currentPreviewContainer) {
        currentPreviewContainer.setAttribute("data-current-pdf-path", newPath);
        var chantTitleElement = currentPreviewContainer.querySelector(".part-column h1");
        if (chantTitleElement) {
            var suggestedName = buildChantDisplayNameFromPath(newPath);
            if (suggestedName) {
                chantTitleElement.textContent = suggestedName;
            }
        }
    }

    var suggestedName = buildChantDisplayNameFromPath(newPath);
    if (currentPreviewChantEntry) {
        currentPreviewChantEntry.path = newPath;
        if (suggestedName) {
            currentPreviewChantEntry.name = suggestedName;
            currentPreviewChantName = suggestedName;
        }
        console.log('[pdf-debug] updated chant entry directly', { name: currentPreviewChantEntry.name, path: currentPreviewChantEntry.path });
    } else if (window.programme && Array.isArray(programme.chants)) {
        var chantNameToUpdate = currentPreviewChantName || (currentPreviewContainer && currentPreviewContainer.querySelector(".part-column h1") ? currentPreviewContainer.querySelector(".part-column h1").textContent.trim() : null);
        if (chantNameToUpdate) {
            for (var i = 0; i < programme.chants.length; i++) {
                if (programme.chants[i] && programme.chants[i].type === "chant" && programme.chants[i].name === chantNameToUpdate) {
                    programme.chants[i].path = newPath;
                    if (suggestedName) {
                        programme.chants[i].name = suggestedName;
                    }
                    break;
                }
            }
        }
    }

    markAsChanged();

    // Used by open-external-pdf-btn fallback logic in the parent page.
    window.lastLoadedPdfUrl = updatedUrl || (window.location.origin + "/pdf/" + encodeURI(newPath));
}

function handlePdfPathChanged(event) {
    if (!event || !event.detail) return;

    var newPath = normalizePdfPath(event.detail.path || event.detail.url || "");
    if (!newPath) return;

    var updatedUrl = event.detail.url;
    if (!updatedUrl) {
        updatedUrl = window.location.origin + "/pdf/" + encodeURI(newPath);
    }

    updateCurrentChantPath(newPath, updatedUrl);
}

function attachPdfPathListener() {
    if (pdfPathListenerAttached) return;
    var iframe = document.getElementById("pdf-visualisation-viewer");
    if (!iframe || !iframe.contentWindow) return;

    try {
        iframe.contentWindow.addEventListener("pdfPathChanged", handlePdfPathChanged);
        pdfPathListenerAttached = true;
    } catch (e) {
        console.log("Unable to attach pdfPathChanged listener", e);
    }
}

function openChantPdf(el, chantPath) {
    var normalizedPath = normalizePdfPath(chantPath);
    var initialUrl = window.location.origin + '/pdf/' + normalizedPath;
    var container = el.closest("div[id^='chant_']");
    currentPreviewLabel = null;
    currentPreviewInput = null;
    currentPreviewContainer = null;
    currentPreviewChantName = null;

    currentPreviewChantEntry = null;

    if (container) {
        console.log('[pdf-debug] openChantPdf container found', { chantPath: chantPath, containerId: container.id });
        currentPreviewContainer = container;
        currentPreviewLabel = container.querySelector(".text_path_chant");
        currentPreviewInput = container.querySelector("input[type='url'][id^='path_']");
        var chantTitle = container.querySelector(".part-column h1");
        if (chantTitle) {
            currentPreviewChantName = chantTitle.textContent.trim();
            if (window.programme && Array.isArray(programme.chants)) {
                for (var j = 0; j < programme.chants.length; j++) {
                    if (programme.chants[j] && programme.chants[j].type === "chant" && programme.chants[j].name === currentPreviewChantName) {
                        currentPreviewChantEntry = programme.chants[j];
                        console.log('[pdf-debug] matched chant entry', { name: currentPreviewChantName, path: programme.chants[j].path });
                        break;
                    }
                }
            }
        }
    }

    window.lastLoadedPdfUrl = initialUrl;

    if(window.innerWidth > 750) {
        loadPdfFromUrl(initialUrl);
        setTimeout(attachPdfPathListener, 0);
    } else {
        window.open(initialUrl, '_blank');
    }
}

document.addEventListener('DOMContentLoaded', function() {
    var iframe = document.getElementById("pdf-visualisation-viewer");
    if (iframe) {
        iframe.addEventListener('load', function() {
            pdfPathListenerAttached = false;
            attachPdfPathListener();
        });
    }

    window.addEventListener('message', function(event) {
        console.log('[pdf-debug] parent message received', { type: event.data && event.data.type, origin: event.origin, data: event.data });
        if (!event.data || (event.data.type !== 'pdfSelectionChanged' && event.data.type !== 'visualisationPdfChanged')) return;
        if (event.origin && event.origin !== window.location.origin) return;

        var payload = event.data;
        var newPath = normalizePdfPath(payload.path || payload.relativePath || "");
        if (!newPath) {
            console.log('[pdf-debug] no usable path in message payload', payload);
            return;
        }

        var updatedUrl = payload.url || payload.fileUrl || (window.location.origin + "/pdf/" + encodeURI(newPath));
        updateCurrentChantPath(newPath, updatedUrl);
    });
});

function initFormulaire()
{
    example_version = true;
  var html_chants = "";
  for(var i=programme.chants.length-1; i>=0; i--)
  {
    if(programme.chants[i].type == "partie")
    {
        if(html_chants != "")html_chants = '<div class="nice-form-group" id="list_'+codage_path_javascript(programme.chants[i].name)+'">' + html_chants + '</div>';
      var code_html = add_section(programme.chants[i], html_chants);
      $('#description').after(code_html);
      $('#description_list').after(add_link_section(programme.chants[i].name));
      html_chants = "";
    }
        else if(programme.chants[i].type == "texte")
        {
            html_chants = add_texte(programme.chants[i]) + html_chants;
        }
        else
    {
      html_chants = add_chant(programme.chants[i]) + html_chants;
    }
    
  }
  if(html_chants != "") {
    // TO DO !!!
  }

  // paroisse :
    initializeParoisseSelect();

  // lieu
  document.getElementById("programme_lieu").value = programme.lieu;

  // occation
  document.getElementById("programme_occasion").value = programme.occasion;

  // date
  document.getElementById("programme_date").value = programme.date;

  // description
  document.getElementById("programme_description").value = programme.description;

  // AELF
  document.getElementById("programme_aelf").checked = Boolean(programme.aelf);

  // title
  document.getElementById("title_section").innerHTML = '<div class="href-target" id="intro"></div>' + "<h1 class='package-name'>Messe du " + programme.date + " à " + programme.lieu + " pour " + programme.occasion + "</h1><p>Paroisse de " + programme.paroisse + ".</p>";

  // Add change listeners to form fields
    var formFields = ['select_paroisse', 'programme_lieu', 'programme_occasion', 'programme_date', 'programme_description', 'programme_aelf'];
  formFields.forEach(function(fieldId) {
    var field = document.getElementById(fieldId);
    if (field) {
      field.addEventListener('input', markAsChanged);
      field.addEventListener('change', markAsChanged);
    }
  });

}

function partieIconsMarkup(size) {
    return '<span class="programme-part-icons" aria-hidden="true" hidden>\
        <img data-part-icon="chant" src="../components/icons/double_note.svg" style="height:'+size+'" alt="" hidden>\
        <img data-part-icon="texte" src="../components/icons/doc.png" style="height:'+size+'" alt="" hidden>\
    </span>';
}

function updatePartieIcons() {
    document.querySelectorAll('section[id^="part_"]').forEach(function(section) {
        var content = document.getElementById('doc_' + section.id.slice(5));
        var hasChant = Boolean(content && content.querySelector('div[id^="chant_"]'));
        var hasTexte = Boolean(content && content.querySelector('[data-programme-texte]'));
        var link = document.getElementById('link_' + section.id.slice(5));

        [section, link].forEach(function(element) {
            if (!element) return;
            var icons = element.querySelector('.programme-part-icons');
            if (!icons) return;
            icons.hidden = !hasChant && !hasTexte;
            icons.querySelector('[data-part-icon="chant"]').hidden = !hasChant;
            icons.querySelector('[data-part-icon="texte"]').hidden = !hasTexte;
        });
    });
}

function partieItems(section) {
    return Array.from(section.querySelectorAll('div[id^="chant_"], div[data-programme-texte]'));
}

function updatePartieItemOrder() {
    document.querySelectorAll('section[id^="part_"]').forEach(function(section) {
        var items = partieItems(section);
        items.forEach(function(item, index) {
            var up = item.querySelector('.programme-item-up');
            var down = item.querySelector('.programme-item-down');
            if (up) up.disabled = index === 0;
            if (down) down.disabled = index === items.length - 1;
        });
    });
}

function movePartieItem(button, direction) {
    var item = button.closest('div[id^="chant_"], div[data-programme-texte]');
    var section = item && item.closest('section[id^="part_"]');
    if (!section) return;

    var items = partieItems(section);
    var index = items.indexOf(item);
    var target = items[index + direction];
    if (index < 0 || !target) return;

    if (direction < 0) target.before(item);
    else target.after(item);
    updatePartieItemOrder();
    markAsChanged();
    if (!button.disabled) button.focus();
    else item.querySelector(direction < 0 ? '.programme-item-down' : '.programme-item-up').focus();
}

function partieItemOrderMarkup() {
    return '<div class="column programme-item-order">\
        <button type="button" class="programme-item-up" title="Monter cet élément" aria-label="Monter cet élément" onclick="movePartieItem(this, -1)" disabled>&#8593;</button>\
        <button type="button" class="programme-item-down" title="Descendre cet élément" aria-label="Descendre cet élément" onclick="movePartieItem(this, 1)" disabled>&#8595;</button>\
    </div>';
}

var observedProgrammeTexteBodies = new WeakSet();
var programmeTexteResizeObserver = typeof ResizeObserver === 'function'
    ? new ResizeObserver(function(entries) {
        entries.forEach(function(entry) {
            var row = entry.target.closest('[data-programme-texte]');
            if (row) updateProgrammeTextePreview(row);
        });
    })
    : null;

function updateProgrammeTextePreview(row) {
    var display = row.querySelector('.programme-texte-content-display');
    var button = row.querySelector('.programme-texte-expand');
    if (!display || !button) return;

    if (display.hidden) {
        button.hidden = true;
        return;
    }
    if (!display.getClientRects().length) return;

    var lineHeight = parseFloat(window.getComputedStyle(display).lineHeight);
    var isLong = display.scrollHeight > Math.ceil(lineHeight * 6);
    if (!isLong && row.classList.contains('is-texte-expanded')) {
        row.classList.remove('is-texte-expanded');
        button.setAttribute('aria-expanded', 'false');
        button.textContent = 'Afficher la suite';
    }
    if (button.hidden !== !isLong) button.hidden = !isLong;
}

function updateProgrammeTextePreviews() {
    document.querySelectorAll('[data-programme-texte]').forEach(function(row) {
        var body = row.querySelector('.programme-texte-body');
        if (body && programmeTexteResizeObserver && !observedProgrammeTexteBodies.has(body)) {
            observedProgrammeTexteBodies.add(body);
            programmeTexteResizeObserver.observe(body);
        }
        updateProgrammeTextePreview(row);
    });
}

function toggleProgrammeTexte(element) {
    var row = element.closest('[data-programme-texte]');
    if (!row) return;
    var expanded = row.classList.toggle('is-texte-expanded');
    element.setAttribute('aria-expanded', String(expanded));
    element.textContent = expanded ? 'Afficher moins' : 'Afficher la suite';
}

document.addEventListener('DOMContentLoaded', function() {
    var page = document.querySelector('.demo-page');
    if (!page) return;
    new MutationObserver(function() {
        updatePartieIcons();
        updatePartieItemOrder();
        updateProgrammeTextePreviews();
    }).observe(page, { childList: true, subtree: true });
    updatePartieIcons();
    updatePartieItemOrder();
    updateProgrammeTextePreviews();
    window.addEventListener('resize', updateProgrammeTextePreviews);
});

function add_section(partie, chants) {
    var reponseFlag = partie.reponse ? 'true' : 'false';
    var lectureFlag = partie.lecture ? 'true' : 'false';
    return '<section id="part_'+codage_path_javascript(partie.name)+'" data-partie-reponse="'+reponseFlag+'" data-partie-lecture="'+lectureFlag+'">\
    <div class="href-target" id="'+codage_path_javascript(partie.name)+'_link"></div>\
    <div id="" class="entete" onclick="" ondblclick="">\
        <div class="row">\
            <div class="column">'+partieIconsMarkup('1em')+'</div>\
            <div class="column part-column"><h1 id="h1_'+codage_path_javascript(partie.name)+'">'+partie.name+'</h1></div>\
            <div class="column"><img class="button" src="../components/icons/edit.png"\
                    style="height:1.2em;right:0px;margin-right:16px" onclick="modify_part(this)"></div>\
            <div class="column"><img class="button" src="../components/icons/delete.png"\
                    style="height:1.2em;right:0px;margin-right:8px" onclick="delete_part(this)"></div>\
            <div class="column" style="margin-left:10px"><img class="button" src="../components/icons/up-arrow.png"\
                    style="height:1.2em;right:0px;margin-right:8px" onclick="move_up_part(this)"></div>\
            <div class="column" style="margin-left:10px"><img class="button" src="../components/icons/down-arrow.png"\
                    style="height:1.2em;right:0px;margin-right:8px" onclick="move_down_part(this)"></div>\
        </div>\
    </div>\
    <div id="doc_'+codage_path_javascript(partie.name)+'">\
        '+chants+'<!-- Chants here -->\
    </div>\
    <details>\
        <summary>\
            <div class="toggle-code" onclick="add_new_chant(this)">+ Ajouter un chant en plus</div>\
            <div class="toggle-code" onclick="add_new_part(this)">< > Ajouter une partie ci-dessous</div>\
            <div class="toggle-code" onclick="add_new_texte(this)">+ Ajouter un texte en plus</div>\
        </summary>\
    </details>\
</section>';
}

function add_link_section(name) {   // For the navigation
    return '<li id="link_'+codage_path_javascript(name)+'">\
    <a href="#'+codage_path_javascript(name)+'_link">\
        '+partieIconsMarkup('1.25em')+'\
        '+name+'</a>\
    </li>';
}

function link_section(name) {
    return '<a href="#'+codage_path_javascript(name)+'_link">\
        '+partieIconsMarkup('1.25em')+'\
        '+name+'</a>';
}

function add_chant(chant, modification_visible=false) {
    var modification_style = "";
    var text_path = chant.path;
    var click_action = 'onclick="openChantPdf(this, \''+chant.path.replaceAll("'","\\'")+'\')"';
    var icon_path = "../components/icons/pdf.png";
    if(text_path == "null") {
        text_path = "";
        click_action = "";
        icon_path = "../components/icons/doc.png"; // Text-only entry (e.g. AELF reading), not a PDF chant.
    }
    if(modification_visible == false)
        modification_style = 'style="position:absolute;visibility:collapse"';
    return '<div id="chant_'+codage_path_javascript(chant.name)+'" style="margin-top:16px"><div class="row">\
            <div class="column"><h1>\
                <div class="row"><div class="column"><img src="'+icon_path+'" style="height:1em">\
            </h1></div>\
            <div class="column part-column"><h1 '+click_action+' style="white-space: normal;">'+chant.name+'</h1></div>\
            <!--<div class="column"><img src="../components/icons/edit.png"\
                    style="height:1.2em;right:0px;margin-right:16px" onclick="modify_chant(this)"></div>-->\
            <div class="column"><img class="button" src="../components/icons/edit.png"\
                    style="height:1.2em;right:0px;margin-right:8px" onclick="edit_chant(this)"></div>\
            <div class="column"><img class="button" src="../components/icons/delete.png"\
                    style="height:1.2em;right:0px;margin-right:8px" onclick="delete_chant(this)"></div>\
                '+partieItemOrderMarkup()+'\
            <!--<div class="column" style="margin-left:10px"><img src="../components/icons/up-arrow.png"\
                    style="height:1.2em;right:0px;margin-right:8px" onclick="move_up_chant(this)"></div>\
            <div class="column" style="margin-left:10px"><img src="../components/icons/down-arrow.png"\
                    style="height:1.2em;right:0px;margin-right:8px" onclick="move_down_chant(this)"></div>-->\
        </div>\
        <label class="text_path_chant" style="white-space: normal;">'+text_path+'</label>\
        <div class="nice-form-group acWrap" '+modification_style+'><input type="url" placeholder="/type/chant... (ex: cantique/chantez avec moi/)" value="'+text_path+'" id="path_'+codage_path_javascript(chant.name)+'" class="icon-left"/>\
        <script>\
            ac.attach({\
                target: document.getElementById("path_'+codage_path_javascript(chant.name)+'"),\
                data: "../../components/autocomplete/autocomplete_path.php",\
                exec: select_chant\
            });\
        </script></div></div>';
}


var programmeTexteCounter = 0;

function escapeHtml(value) {
    return String(value || '').replace(/[&<>"']/g, function(character) {
        return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'}[character];
    });
}

function add_texte(texte) {
    var rowId = 'texte_' + (++programmeTexteCounter);
    var title = escapeHtml(texte.name || 'Nouveau texte');
    var content = escapeHtml(texte.contenu || '');
    var aelfType = texte.aelfType ? ' data-aelf-texte="' + escapeHtml(texte.aelfType) + '"' : '';
    return '<div id="'+rowId+'" class="programme-texte-row" data-programme-texte'+aelfType+'>\
        <div class="row programme-texte-heading">\
            <div class="column"><img src="../components/icons/doc.png" style="height:1em" alt="Texte"></div>\
            <div class="column programme-texte-title"><span class="programme-texte-name-display">'+title+'</span><input type="text" class="programme-texte-name" value="'+title+'" aria-label="Titre du texte" readonly hidden oninput="markAsChanged()"></div>\
            <div class="column"><button type="button" class="programme-texte-edit" title="Modifier le texte" aria-label="Modifier le texte" onclick="setTexteEditing(this, true)"><img src="../components/icons/edit.png" alt=""></button><button type="button" class="programme-texte-validate" title="Valider les modifications" aria-label="Valider les modifications" onclick="setTexteEditing(this, false)" hidden>&#10003;</button></div>\
            <div class="column"><img class="button" src="../components/icons/delete.png" style="height:1.2em;margin-right:8px" alt="Supprimer" onclick="delete_texte(this)"></div>\
            '+partieItemOrderMarkup()+'\
        </div>\
        <div class="nice-form-group programme-texte-body"><div id="'+rowId+'-content" class="programme-texte-content-display">'+content+'</div><button type="button" class="programme-texte-expand" aria-controls="'+rowId+'-content" aria-expanded="false" onclick="toggleProgrammeTexte(this)" hidden>Afficher la suite</button><textarea class="programme-texte-content" rows="5" maxlength="15000" placeholder="Saisissez le texte du chant" readonly hidden oninput="markAsChanged()">'+content+'</textarea></div>\
    </div>';
}

function setTexteEditing(element, editing) {
    var row = element.closest('[data-programme-texte]');
    if (!row) return;

    var title = row.querySelector('.programme-texte-name');
    var content = row.querySelector('.programme-texte-content');
    var titleDisplay = row.querySelector('.programme-texte-name-display');
    var contentDisplay = row.querySelector('.programme-texte-content-display');
    if (!editing) {
        titleDisplay.textContent = title.value;
        contentDisplay.textContent = content.value;
    }
    title.readOnly = !editing;
    content.readOnly = !editing;
    title.hidden = !editing;
    content.hidden = !editing;
    titleDisplay.hidden = editing;
    contentDisplay.hidden = editing;
    row.querySelector('.programme-texte-edit').hidden = editing;
    row.querySelector('.programme-texte-validate').hidden = !editing;
    updateProgrammeTextePreview(row);

    if (editing) title.focus();
}

// Manage ID
function codage_path_javascript(path)
{
    return path.replaceAll(",","µ").replaceAll("/","°").replaceAll("\.","¨").replaceAll("'","¤").replaceAll(" ","§") // remplacement des caractères spéciaux pour éviter les problèmes avec le javascript
}

function decodage_path_javascript(path)
{
    return path.replaceAll("µ",",").replaceAll("°","/").replaceAll("¨","\.").replaceAll("¤","'").replaceAll("§"," ")
}

// Action
function delete_part(element) {
    reset_modified_chant();
    var id_part = element.closest("section").id.slice(5);
    console.log("delete_part");
    document.getElementById("part_"+id_part).remove();
    document.getElementById("link_"+id_part).remove();
    markAsChanged();
}
function delete_chant(element) {
    reset_modified_chant();
    console.log(element);
    element.parentElement.parentElement.parentElement.remove();
    markAsChanged();
}
function delete_texte(element) {
    var row = element.closest('[data-programme-texte]');
    if (row) {
        row.remove();
        markAsChanged();
    }
}
function reset_modified_chant(){
    if(chant_modified != null) {
        chant_modified.style.visibility = "collapse";
        chant_modified.style.position = "absolute";
    }
}
function edit_chant(element) {
    reset_modified_chant();
    chant_modified = element.parentElement.parentElement.parentElement.lastElementChild;
    chant_modified.style.visibility = "visible";
    chant_modified.style.position = "relative";
    console.log(chant_modified.parentElement.id.slice(6));
    ac.attach({
        target: document.getElementById("path_"+chant_modified.parentElement.id.slice(6)),
        data: "../../components/autocomplete/autocomplete_path.php",
        exec: select_chant
    });
}
function select_chant(element, path) {
    var name = path.split("/");
    var chant = {
        name: name[name.length-1],
        path: path
    };
    element.parentElement.parentElement.parentElement.outerHTML = add_chant(chant);
    
}
function move_up_part(element) {
    var id_part = element.closest("section").id.slice(5);
    console.log("move_up_part");
    if(!element.closest("section").previousSibling.id.includes("part"))
        return;
    var part_before = element.closest("section").previousSibling.id.slice(5);
    if(part_before != null){
        document.querySelector('#part_' + part_before).before(document.querySelector('#part_' + id_part));
        document.querySelector('#link_' + part_before).before(document.querySelector('#link_' + id_part));
    }
}
/*function move_up_chant(element) {
    var id_part = element.closest("span").id.slice(5);
    console.log("move_up_part");
    var part_before = programme.getPreviousPart(decodage_path_javascript(id_part));
    console.log("before : " + part_before);
    if(part_before != null){
        document.querySelector('#part_' + part_before).before(document.querySelector('#part_' + id_part));
        document.querySelector('#link_' + part_before).before(document.querySelector('#link_' + id_part));
        programme.echange2(decodage_path_javascript(id_part), "partie", null, part_before, "partie", null);
    }
}*/
function move_down_part(element) {
    reset_modified_chant();
    var id_part = element.closest("section").id.slice(5);
    console.log("move_down_part");
    if(!element.closest("section").nextSibling.id.includes("part"))
        return;
    var part_after = element.closest("section").nextSibling.id.slice(5);
    if(part_after != null) {
        document.querySelector('#part_' + part_after).after(document.querySelector('#part_' + id_part));
        document.querySelector('#link_' + part_after).after(document.querySelector('#link_' + id_part));
    }
}
function add_new_chant(element) {
    reset_modified_chant();
    var id_part = element.closest("section").id.slice(5);
    console.log("add_new_chant");
    var chant = {'name': 'nouveau chant', "type" : "chant", "path": "null"};
    //let parser = new DOMParser();
    //let doc = parser.parseFromString(add_chant(chant), 'text/html');
    if(document.getElementById("list_"+id_part)) {
        document.getElementById("list_"+id_part).insertAdjacentHTML('beforeend', add_chant(chant, true));
    }
    else {
        document.getElementById("doc_"+id_part).innerHTML = '<div class="nice-form-group" id="list_'+id_part+'">' + add_chant(chant,true) + '</div>';
    }
    ac.attach({
        target: document.getElementById("path_"+codage_path_javascript(chant.name)),
        data: "../../components/autocomplete/autocomplete_path.php",
        exec: select_chant
    });
    markAsChanged();

}
function add_new_texte(element) {
    reset_modified_chant();
    var sectionId = element.closest('section').id.slice(5);
    var container = document.getElementById('list_' + sectionId);
    if (!container) {
        container = document.createElement('div');
        container.className = 'nice-form-group';
        container.id = 'list_' + sectionId;
        document.getElementById('doc_' + sectionId).appendChild(container);
    }
    container.insertAdjacentHTML('beforeend', add_texte({name: 'Nouveau texte', contenu: ''}));
    container.lastElementChild.querySelector('.programme-texte-edit').focus();
    markAsChanged();
}

function add_new_part(element) {
    reset_modified_chant();
    console.log("add_new_part");
    var section = element.closest("section");
    var partie = {'name': 'nouvelle partie', "partie" : "chant", "path": null};
    let parser = new DOMParser();
    let doc = parser.parseFromString(add_section(partie, ""), 'text/html');
    let nav = parser.parseFromString(add_link_section('nouvelle partie'), 'text/html');

    // The description block is the anchor used for the very first part.
    if (section.id === "description") {
        document.querySelector('#description').after(doc.body.firstChild);
        document.querySelector('#description_list').after(nav.body.firstChild);
    } else {
        var id_part = section.id.slice(5);
        document.querySelector('#part_' + id_part).after(doc.body.firstChild);
        document.querySelector('#link_' + id_part).after(nav.body.firstChild);
    }

    markAsChanged();
}
var pendingPartSectionId = null;
var availablePartOptions = [];

function renderPartOptions() {
    var select = document.getElementById("partie-picker-select");
    var search = document.getElementById("partie-picker-search");
    var filter = search ? search.value.trim().toLowerCase() : "";

    select.innerHTML = "";
    availablePartOptions
        .filter(function(partie) {
            return !filter || partie.nom.toLowerCase().indexOf(filter) !== -1;
        })
        .forEach(function(partie) {
            var option = document.createElement("option");
            option.value = partie.nom;
            option.textContent = partie.nom;
            select.appendChild(option);
        });
}

function getUsedPartNames() {
    return Array.prototype.map.call(
        document.querySelectorAll("section[id^='part_'] h1[id^='h1_']"),
        function(element) { return element.textContent.trim(); }
    );
}

function applyPartRename(id_part, name_part, selectedPartie) {
    document.getElementById("h1_"+id_part).innerHTML = name_part;
    document.getElementById("link_"+id_part).innerHTML = link_section(name_part);
    document.getElementById("h1_"+id_part).id = "h1_"+codage_path_javascript(name_part);
    document.getElementById("doc_"+id_part).id = "doc_"+codage_path_javascript(name_part);
    document.getElementById("link_"+id_part).id = "link_"+codage_path_javascript(name_part);
    document.getElementById(id_part+"_link").id = codage_path_javascript(name_part)+"_link";
    document.getElementById("part_"+id_part).id = "part_"+codage_path_javascript(name_part);

    var section = document.getElementById("part_"+codage_path_javascript(name_part));
    if (section) {
        section.setAttribute('data-partie-reponse', selectedPartie && selectedPartie.reponse ? 'true' : 'false');
        section.setAttribute('data-partie-lecture', selectedPartie && selectedPartie.lecture ? 'true' : 'false');
    }

    markAsChanged();
}

async function modify_part(element) {
    reset_modified_chant();

    var sectionId = element.closest("section").id.slice(5);
    var dialog = document.getElementById("partie-picker-dialog");
    var search = document.getElementById("partie-picker-search");

    try {
        var response = await fetch(getProgrammeApiUrl() + "?action=parties", { credentials: 'include' });
        var payload = await response.json().catch(function() { return null; });

        if (!response.ok || !payload || !payload.success) {
            throw new Error((payload && payload.message) || ("HTTP " + response.status));
        }

        // Parts already placed in the program cannot be selected again.
        var used = getUsedPartNames();
        availablePartOptions = (payload.parties || []).filter(function(partie) {
            return used.indexOf(partie.nom) === -1;
        });

        if (!availablePartOptions.length) {
            alert("Toutes les parties disponibles sont deja utilisees dans ce programme.");
            return;
        }

        if (search) {
            search.value = "";
        }
        renderPartOptions();

        pendingPartSectionId = sectionId;
        dialog.showModal();
    } catch (error) {
        alert("Impossible de charger la liste des parties : " + error.message);
    }
}

document.addEventListener("DOMContentLoaded", function() {
    var dialog = document.getElementById("partie-picker-dialog");
    var form = document.getElementById("partie-picker-form");
    if (!dialog || !form) {
        return;
    }

    form.addEventListener("submit", function(event) {
        event.preventDefault();

        var name = document.getElementById("partie-picker-select").value;
        if (pendingPartSectionId && name && name !== decodage_path_javascript(pendingPartSectionId)) {
            var selectedPartie = availablePartOptions.find(function(partie) { return partie.nom === name; });
            applyPartRename(pendingPartSectionId, name, selectedPartie);
        }

        pendingPartSectionId = null;
        dialog.close();
    });

    dialog.querySelectorAll("[data-close-dialog]").forEach(function(button) {
        button.addEventListener("click", function() {
            pendingPartSectionId = null;
            dialog.close();
        });
    });

    var search = document.getElementById("partie-picker-search");
    if (search) {
        search.addEventListener("input", renderPartOptions);
    }
});

var testing = null;
function modify_chant(element) {
    console.log("modify_chant");
    console.log(element);
    testing = element;
}

function collectProgramChantsFromDom() {
    var chants = [];
    var sections = document.querySelectorAll("section[id^='part_']");

    sections.forEach(function(section) {
        var partTitle = section.querySelector("h1[id^='h1_']");
        var partName = partTitle ? partTitle.textContent.trim() : '';

        var programRows = section.querySelectorAll("div[id^='chant_'], div[data-programme-texte]");
        var realItems = [];
        programRows.forEach(function(row) {
            if (row.hasAttribute('data-aelf-reading')) {
                return; // AELF reading text: never persisted.
            }

            if (row.hasAttribute('data-programme-texte')) {
                var nameInput = row.querySelector('.programme-texte-name');
                var contentInput = row.querySelector('.programme-texte-content');
                realItems.push({
                    type: 'texte',
                    name: nameInput ? nameInput.value.trim() : 'Texte',
                    contenu: contentInput ? contentInput.value : '',
                    aelfType: row.getAttribute('data-aelf-texte')
                });
                return;
            }

            var title = row.querySelector(".part-column h1");
            if (!title) return;

            var path = "";
            var label = row.querySelector(".text_path_chant");
            if (label && label.textContent) {
                path = label.textContent.trim();
            } else {
                var input = row.querySelector("input[type='url'][id^='path_']");
                if (input) {
                    path = input.value.trim();
                }
            }

            realItems.push({
                type: "chant",
                name: title.textContent.trim(),
                path: path || "null"
            });
        });

        if (partTitle) {
            chants.push({ type: "partie", name: partName });
        }
        chants = chants.concat(realItems);
    });

    return chants;
}

function getProgrammeIdFromQuery() {
    return new URLSearchParams(window.location.search).get('programmeId') || '';
}

function getProgrammeApiUrl() {
    var config = window.WEBAPP_CONFIG || {};
    return config.PROGRAMME_API || ((config.BASE_URL || '') + 'webapp/api/programme.php');
}

async function postProgrammeAction(action, params) {
    var body = new FormData();
    body.append('action', action);
    Object.keys(params).forEach(function(key) {
        if (params[key] !== null && params[key] !== undefined && params[key] !== '') {
            body.append(key, params[key]);
        }
    });

    var response = await fetch(getProgrammeApiUrl(), { method: 'POST', body: body, credentials: 'include' });
    var payload = await response.json().catch(function() { return null; });

    if (!response.ok || !payload || !payload.success) {
        throw new Error((payload && payload.message) || ('HTTP ' + response.status));
    }

    return payload;
}

async function enregistrer() {
    updateProgrammeInformationFromForm();
    programme.chants = collectProgramChantsFromDom();

    var programmeId = getProgrammeIdFromQuery();
    if (!programmeId) {
        alert("Aucun programme selectionne.");
        return;
    }

    try {
        await postProgrammeAction('programme_save', {
            id: programmeId,
            date: programme.date,
            lieu: programme.lieu,
            occasion: programme.occasion,
            paroisse: programme.paroisse,
            description: programme.description,
            aelf: programme.aelf ? '1' : '0'
        });

        var payload = await postProgrammeAction('items_set', {
            programme_id: programmeId,
            items: JSON.stringify(programme.chants)
        });

        hasUnsavedChanges = false;

        if (payload.unmatched && payload.unmatched.length) {
            alert("Programme enregistre, mais ces chants sont introuvables dans la base :\n" + payload.unmatched.join("\n"));
            return;
        }

        alert("Programme enregistre, vous pouvez fermer la page");
    } catch (error) {
        alert("Probleme dans l'enregistrement du programme : " + error.message);
    }
}

function visualiser() {
    var programmeId = getProgrammeIdFromQuery();
    if (!programmeId) {
        return;
    }
    window.open("./visualisation.php?programmeId=" + encodeURIComponent(programmeId));
}

/**
 * Builds the legacy `programme` object expected by the form from the database.
 */
async function chargerProgramme() {
    var programmeId = getProgrammeIdFromQuery();
    if (!programmeId) {
        alert("Aucun programme selectionne.");
        return;
    }

    var query = new URLSearchParams({ action: 'detail', id: programmeId }).toString();
    var response = await fetch(getProgrammeApiUrl() + '?' + query, { credentials: 'include' });
    var payload = await response.json().catch(function() { return null; });

    if (!response.ok || !payload || !payload.success) {
        alert("Impossible de charger le programme : " + ((payload && payload.message) || response.status));
        return;
    }

    var detail = payload.programme;

    var paroisseSelect = document.getElementById('select_paroisse');
    if (paroisseSelect) {
        paroisseSelect.innerHTML = '<option>choisissez votre paroisse</option>';
        (payload.paroisses || []).forEach(function(paroisse) {
            var option = document.createElement('option');
            option.value = paroisse;
            option.textContent = paroisse;
            paroisseSelect.appendChild(option);
        });
    }

    window.programme = {
        date: detail.date,
        lieu: detail.lieu,
        occasion: detail.occasion,
        paroisse: detail.paroisse,
        description: detail.description || '',
        aelf: Boolean(detail.aelf),
        chants: (payload.items || []).map(function(item) {
            if (item.type === 'partie') {
                return { type: 'partie', name: item.partieNom, reponse: Boolean(item.reponse), lecture: Boolean(item.lecture) };
            }
            if (item.type === 'texte') {
                return { type: 'texte', name: item.name, contenu: item.contenu || '', aelfType: item.aelfType || null };
            }
            return {
                type: 'chant',
                name: item.chantNom,
                path: item.nomFichier
                    ? [item.chantPath, item.chantNom, item.nomFichier].filter(Boolean).join('/')
                    : 'null'
            };
        })
    };

    initFormulaire();

    if (window.programme && programme.aelf) {
        void chargerLecturesAelf(false);
    }
}

async function chargerParoisses() {
    var select = document.getElementById('select_paroisse');
    if (!select) {
        return;
    }

    try {
        var response = await fetch(getProgrammeApiUrl() + '?action=list', { credentials: 'include' });
        var payload = await response.json().catch(function() { return null; });
        var paroisses = (payload && payload.paroisses) || [];

        select.innerHTML = '<option>choisissez votre paroisse</option>';
        paroisses.forEach(function(paroisse) {
            var option = document.createElement('option');
            option.value = paroisse;
            option.textContent = paroisse;
            select.appendChild(option);
        });

        if (window.programme) {
            initializeParoisseSelect();
        }
    } catch (error) {
        console.warn('Impossible de charger la liste des paroisses.', error);
    }
}

