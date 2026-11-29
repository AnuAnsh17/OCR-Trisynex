(function (root, factory) {
    const api = factory(root.BillUtils);
    if (typeof module === "object" && module.exports) module.exports = api;
    if (root?.document) root.document.addEventListener("DOMContentLoaded", () => api.init(root.document, root));
})(typeof globalThis !== "undefined" ? globalThis : this, function (utils) {
    function init(document, window) {
    const byId = id => document.getElementById(id);
    const form = byId("upload-form"), input = byId("pdf-input"), dropZone = byId("drop-zone");
    const filePanel = byId("file-panel"), fileList = byId("selected-files-list"), processButton = byId("process-btn");
    const processingPanel = byId("processing-panel"), errorPanel = byId("error-panel"), results = byId("results-container");
    const picker = byId("document-picker"), pickerWrap = byId("document-picker-wrap");
    let selectedFiles = [], documents = [], activeDoc = null, elapsedTimer = null, startedAt = 0;

    const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
    const humanize = value => String(value ?? "").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().replace(/^./, c => c.toUpperCase());
    const isEmpty = value => value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0);
    const formatValue = value => {
        if (isEmpty(value)) return "";
        if (typeof value === "boolean") return value ? "Yes" : "No";
        if (typeof value === "object") return Array.isArray(value) ? value.map(formatValue).filter(Boolean).join(", ") : "";
        return String(value);
    };
    const fileSize = size => size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / (1024 * 1024)).toFixed(1)} MB`;
    const fileType = file => (file.name.split(".").pop() || "FILE").toUpperCase();
    utils = utils || window.BillUtils;

    byId("choose-files").addEventListener("click", () => input.click());
    dropZone.addEventListener("click", event => { if (!event.target.closest("button")) input.click(); });
    dropZone.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); input.click(); } });
    input.addEventListener("change", () => addFiles(Array.from(input.files || [])));
    byId("clear-files").addEventListener("click", clearFiles);
    picker.addEventListener("change", () => showDocument(Number(picker.value)));
    byId("close-json").addEventListener("click", () => byId("json-display-wrapper").classList.add("hidden"));
    document.querySelectorAll("[data-json]").forEach(button => button.addEventListener("click", () => showJson(button.dataset.json)));
    byId("download-json-btn").addEventListener("click", downloadJson);

    function addFiles(files) {
        const allowed = /\.(pdf|png|jpe?g)$/i;
        selectedFiles.push(...files.filter(file => allowed.test(file.name)));
        const transfer = new DataTransfer();
        selectedFiles.forEach(file => transfer.items.add(file));
        input.files = transfer.files;
        renderFiles();
    }
    function clearFiles() {
        selectedFiles = [];
        input.value = "";
        filePanel.classList.add("hidden");
        byId("group-images-row").classList.add("hidden");
        dropZone.classList.remove("compact");
    }
    function renderFiles() {
        if (!selectedFiles.length) { clearFiles(); return; }
        filePanel.classList.remove("hidden");
        dropZone.classList.add("compact");
        byId("file-count").textContent = `${selectedFiles.length} ${selectedFiles.length === 1 ? "file" : "files"}`;
        const imagesCount = selectedFiles.filter(file => /\.(png|jpe?g)$/i.test(file.name)).length;
        byId("group-images-row").classList.toggle("hidden", imagesCount < 2);
        fileList.innerHTML = selectedFiles.map((file, index) => `
            <li class="file-row" data-index="${index}">
                <span class="file-type-mark">${escapeHtml(fileType(file))}</span>
                <span class="file-details"><strong title="${escapeHtml(file.name)}">${escapeHtml(file.name)}</strong><small>${escapeHtml(fileType(file))} · ${fileSize(file.size)}</small></span>
                <span class="file-order-controls"><button type="button" class="icon-button" data-move="${index}" data-by="-1" aria-label="Move ${escapeHtml(file.name)} up" ${index === 0 ? "disabled" : ""}>↑</button><button type="button" class="icon-button" data-move="${index}" data-by="1" aria-label="Move ${escapeHtml(file.name)} down" ${index === selectedFiles.length - 1 ? "disabled" : ""}>↓</button></span>
                <button type="button" class="icon-button remove-file" data-remove="${index}" aria-label="Remove ${escapeHtml(file.name)}">×</button>
            </li>`).join("");
    }
    fileList.addEventListener("click", event => {
        const remove = event.target.closest("[data-remove]");
        if (remove) { selectedFiles.splice(Number(remove.dataset.remove), 1); syncInput(); renderFiles(); return; }
        const move = event.target.closest("[data-move]");
        if (!move) return;
        const from = Number(move.dataset.move), to = from + Number(move.dataset.by);
        if (to < 0 || to >= selectedFiles.length) return;
        [selectedFiles[from], selectedFiles[to]] = [selectedFiles[to], selectedFiles[from]];
        syncInput(); renderFiles();
    });
    function syncInput() { const transfer = new DataTransfer(); selectedFiles.forEach(file => transfer.items.add(file)); input.files = transfer.files; }
    ["dragenter", "dragover"].forEach(name => dropZone.addEventListener(name, event => { event.preventDefault(); dropZone.classList.add("drag-over"); }));
    ["dragleave", "drop"].forEach(name => dropZone.addEventListener(name, event => { event.preventDefault(); dropZone.classList.remove("drag-over"); }));
    dropZone.addEventListener("drop", event => addFiles(Array.from(event.dataTransfer?.files || [])));

    form.addEventListener("submit", async event => {
        event.preventDefault();
        if (!selectedFiles.length) return;
        setBusy(true);
        errorPanel.classList.add("hidden"); results.classList.add("hidden");
        processingPanel.classList.remove("hidden");
        byId("processing-title").textContent = "Processing your document";
        byId("processing-message").textContent = "Smart Utility is working locally. The current API reports results when processing finishes.";
        startedAt = Date.now();
        updateElapsed();
        elapsedTimer = window.setInterval(updateElapsed, 1000);
        const payload = new FormData();
        selectedFiles.forEach(file => payload.append("files", file, file.name));
        payload.append("group_images", String(byId("group-images").checked));
        payload.append("force_ocr", String(byId("force-ocr")?.checked || false));
        try {
            const response = await fetch("/api/ingest", { method: "POST", body: payload });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail || `Request failed (${response.status})`));
            documents = data.documents || [data];
            picker.innerHTML = documents.map((doc, index) => `<option value="${index}">${escapeHtml(doc.document?.document?.filename || doc.document_id || `Document ${index + 1}`)} · ${escapeHtml(doc.status || "unknown")}</option>`).join("");
            pickerWrap.classList.toggle("hidden", documents.length < 2);
            showDocument(0);
            results.classList.remove("hidden");
            processingPanel.classList.add("hidden");
            results.scrollIntoView({ behavior: "smooth", block: "start" });
        } catch (error) {
            processingPanel.classList.add("hidden");
            renderError(error);
        } finally {
            if (elapsedTimer) window.clearInterval(elapsedTimer);
            setBusy(false);
        }
    });
    function setBusy(busy) {
        processButton.disabled = busy;
        processButton.querySelector("span:first-child").textContent = busy ? "Processing…" : "Process document";
        processingPanel.setAttribute("aria-busy", String(busy));
    }
    function updateElapsed() { byId("processing-elapsed").textContent = `Elapsed ${Math.floor((Date.now() - startedAt) / 1000)}s`; }
    function renderError(error) {
        errorPanel.classList.remove("hidden");
        errorPanel.innerHTML = `<strong>Processing failed</strong><p>${escapeHtml(error.message || "The server could not process this upload.")}</p><div class="error-actions"><button type="button" id="retry-button" class="secondary-button">Try again</button><button type="button" id="back-button" class="quiet-button">Back to upload</button></div>`;
        byId("retry-button").addEventListener("click", () => form.requestSubmit());
        byId("back-button").addEventListener("click", () => { errorPanel.classList.add("hidden"); byId("upload-heading").scrollIntoView({ behavior: "smooth" }); });
    }

    function showDocument(index) {
        const data = documents[index];
        if (!data) return;
        activeDoc = data;
        renderResult(data);
    }
    function renderResult(data) {
        const normalized = data.document || {}, doc = normalized.document || {}, semantic = data.semantic || {};
        const raw = data.raw_ocr || {}, pages = raw.pages || [];
        const failedPages = pages.filter(page => page.status === "failed").length;
        const status = data.status || raw.status || "unknown";
        byId("result-heading").textContent = status === "completed" ? "Processing complete" : status === "completed_with_errors" ? "Completed with warnings" : status === "failed" ? "Processing failed" : "Processing finished";
        byId("result-status").textContent = humanize(status);
        byId("result-status").className = `result-pill ${status === "failed" ? "is-error" : status === "completed_with_errors" ? "is-warning" : "is-success"}`;
        byId("result-filename").textContent = doc.filename || (raw.sources || []).map(source => source.filename).join(", ") || "Uploaded document";
        const timingText = data.timing?.total_ms 
            ? `⚡ ${data.timing.total_ms < 1000 ? Math.round(data.timing.total_ms) + "ms" : (data.timing.total_ms / 1000).toFixed(2) + "s"} (${raw.ocr_engine || "OCR"})` 
            : "";
        byId("result-meta").textContent = [
            humanize(doc.document_type || "unknown document"), 
            `${doc.page_count ?? pages.length ?? 0} ${(doc.page_count ?? pages.length) === 1 ? "page" : "pages"}`, 
            `${Math.round((doc.document_type_confidence || 0) * 100)}% type confidence`,
            timingText
        ].filter(Boolean).join(" · ");
        const warning = byId("partial-warning");
        if (failedPages || status === "completed_with_errors") {
            const succeeded = pages.length - failedPages;
            warning.textContent = `${humanize(status)}${pages.length ? ` · ${succeeded} of ${pages.length} pages processed` : ""}${failedPages ? ` · ${failedPages} page${failedPages === 1 ? "" : "s"} reported an OCR error` : ""}`;
            warning.classList.remove("hidden");
        } else warning.classList.add("hidden");
        const resultError = byId("result-error");
        if (status === "failed") {
            resultError.innerHTML = `<strong>Processing failed</strong><p>${escapeHtml(data.error || "The server marked this document as failed.")}</p><div class="error-actions"><button type="button" id="result-retry" class="secondary-button">Try again</button><button type="button" id="result-back" class="quiet-button">Back to upload</button></div>`;
            resultError.classList.remove("hidden");
            byId("result-retry").addEventListener("click", () => form.requestSubmit());
            byId("result-back").addEventListener("click", () => { results.classList.add("hidden"); byId("upload-heading").scrollIntoView({ behavior: "smooth" }); });
        } else resultError.classList.add("hidden");

        renderBillOverview(semantic, status);
        renderSemanticSections(semantic);
        renderDocumentViewer(data);

        renderTables(normalized.tables || []);
        renderValidation(data.validation || {});
        renderOther(normalized, semantic, data.error);
    }
    const displayLabel = key => humanize(key);
    const formatCurrency = value => utils.formatCurrency(value);
    const isMoneyKey = key => /amount|dues|arrears|rebate|payable|surcharge|security_deposit|charges|subsidy|gross|net_payable|rate/i.test(key);
    const hasData = value => !isEmpty(value) && (typeof value !== "object" || Object.keys(value).length > 0);
    function renderBillOverview(semantic, status) {
        const section = byId("bill-overview"), money = semantic.money || {}, provider = semantic.provider || {}, customer = semantic.customer || {}, account = semantic.account || {}, bill = semantic.bill || {}, meter = semantic.meter || {};
        const payable = utils.payable(money), amount = payable?.value;
        section.classList.toggle("hidden", !semantic || !Object.keys(semantic).length);
        byId("payable-amount").textContent = amount == null ? "Not detected" : formatCurrency(amount);
        byId("payable-original").textContent = amount == null ? "No payable amount was returned by the extractor" : `Extracted ${displayLabel(payable.field.split(".").pop())}: ${formatValue(amount)}`;
        byId("bill-provider").textContent = formatValue(provider.name || semantic.domain || "Electricity bill");
        byId("bill-customer").textContent = formatValue(customer.name || customer.name_local || "Customer not detected");
        byId("bill-account").textContent = formatValue(account.account_number || account.consumer_number || account.customer_id || "Account number not detected");
        const entries = [["Bill month", bill.bill_month], ["Bill date", bill.bill_date], ["Due date", bill.due_date], ["Units consumed", meter.units_consumed], ["Status", semantic.bill_status || ""], ["Extraction", humanize(status)]] .filter(([, value]) => hasData(value));
        byId("overview-grid").innerHTML = entries.map(([label, value]) => `<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(formatValue(value))}</strong></div>`).join("");
    }
    const sectionOrder = ["provider", "customer", "account", "bill", "connection", "money", "charges", "meter", "consumption_history", "tariff_slabs", "solar_net_metering", "payment", "security_deposit", "provider_specific_fields", "candidates"];
    function renderSemanticSections(semantic) {
        const root = byId("semantic-sections"), evidence = semantic.evidence || [], candidates = semantic.candidates || {};
        const titles = { provider:"Electricity provider", customer:"Customer details", account:"Account details", bill:"Bill details", connection:"Connection details", money:"Financial breakdown", charges:"Itemized charges", meter:"Meter and consumption", consumption_history:"Consumption history", tariff_slabs:"Tariff slabs", solar_net_metering:"Solar and net metering", payment:"Payment details", security_deposit:"Security deposit", provider_specific_fields:"Provider specific information", candidates:"Fields needing review" };
        root.innerHTML = sectionOrder.map(groupKey => {
            let value = semantic[groupKey];
            if (groupKey === "candidates") value = candidates;
            if (!hasData(value)) return "";
            if (groupKey === "charges") return renderDynamicTable(titles[groupKey], value, groupKey);
            if (groupKey === "tariff_slabs" || groupKey === "consumption_history") return renderDynamicTable(titles[groupKey], value, groupKey);
            if (groupKey === "candidates") return `<details class="semantic-panel"><summary>${escapeHtml(titles[groupKey])}<span class="subtle-label">${Object.keys(value).length} candidate fields</span></summary><div class="semantic-panel-body">${Object.entries(value).map(([path, items]) => `<h4>${escapeHtml(displayLabel(path))}</h4>${renderFieldGrid(items.map((item, index) => ({ key:`Candidate ${index+1}`, value:item.value, path, evidence:[item], candidate:true })))}`).join("")}</div></details>`;
            const items = flattenFields(value, groupKey, evidence);
            if (!items.length) return "";
            return `<details class="semantic-panel" ${["money", "provider", "customer"].includes(groupKey) ? "open" : ""}><summary>${escapeHtml(titles[groupKey])}<span class="subtle-label">${items.length} fields</span></summary><div class="semantic-panel-body">${renderFieldGrid(items)}</div></details>`;
        }).join("");
        root.querySelectorAll("[data-field-path]").forEach(button => button.addEventListener("click", () => showEvidence(button.dataset.fieldPath, button.dataset.evidence)));
    }
    function flattenFields(value, prefix, evidence) {
        return utils.flattenFields(value,prefix,evidence).map(field=>({...field,key:displayLabel(field.path.split(".").pop())}));
    }
    function renderFieldGrid(items) {
        return `<div class="semantic-grid">${items.map(item => {
            const evidence = item.evidence || [], path = item.path || "";
            const value = item.value;
            const shown = utils.formatField(path, value);
            const confidence = evidence.map(entry => entry.confidence).filter(conf => conf !== null && conf !== undefined);
            const status = item.candidate || evidence.some(entry=>entry.needs_review) ? "Needs review" : confidence.length ? `OCR confidence: ${confidence.map(conf => `${Math.round(conf * 100)}%`).join(", ")}` : evidence.length ? "Evidence linked · confidence unavailable" : "Evidence not returned";
            const encodedEvidence = encodeURIComponent(JSON.stringify(evidence));
            return `<button type="button" class="semantic-field ${item.candidate || evidence.some(entry=>entry.needs_review) ? "needs-review" : ""}" data-field-path="${escapeHtml(path)}" data-evidence="${escapeHtml(encodedEvidence)}"><span>${escapeHtml(item.key)}<i>${escapeHtml(status)}</i></span><strong>${escapeHtml(shown)}</strong>${evidence[0]?.source_label ? `<small>${escapeHtml(evidence[0].source_label)} · Original OCR label</small>` : ""}${evidence[0]?.source_text ? `<small lang="und">${escapeHtml(evidence[0].source_text)}</small>` : ""}</button>`;
        }).join("")}</div>`;
    }
    function renderDynamicTable(title, rows, key) {
        const columns = [...new Set(rows.flatMap(row => Object.keys(row || {})).filter(column => column !== "charge_id"))];
        if (!columns.length) return "";
        const table = `<div class="table-scroll"><table class="generic-doc-table"><thead><tr>${columns.map(column => `<th>${escapeHtml(displayLabel(column))}</th>`).join("")}</tr></thead><tbody>${rows.map(row => `<tr>${columns.map(column => `<td>${escapeHtml(typeof row?.[column] === "number" && isMoneyKey(column) ? formatCurrency(row[column]) : formatValue(row?.[column]))}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
        const chart = key === "consumption_history" && rows.length ? renderConsumptionChart(rows) : "";
        return `<details class="semantic-panel"><summary>${escapeHtml(title)}<span class="subtle-label">${rows.length} entries</span></summary><div class="semantic-panel-body">${chart}${table}</div></details>`;
    }
    function renderConsumptionChart(rows) {
        const points = rows.map((row, index) => ({ label: row.period || `Period ${index+1}`, units: Number(row.units) })).filter(point => Number.isFinite(point.units));
        if (!points.length) return "";
        const max = Math.max(...points.map(point => point.units), 1), width = Math.max(360, points.length * 90), chartHeight = 132;
        const bars = points.map((point, index) => { const height = Math.max(2, point.units / max * 94), x = index * 90 + 26; return `<g><rect x="${x}" y="${chartHeight-height-18}" width="38" height="${height}" rx="3" fill="#24775b"/><text x="${x+19}" y="${chartHeight-height-24}" text-anchor="middle">${escapeHtml(point.units)}</text><text x="${x+19}" y="${chartHeight-2}" text-anchor="middle">${escapeHtml(point.label)}</text></g>`; }).join("");
        return `<div class="consumption-chart"><svg role="img" aria-label="Consumption history chart" viewBox="0 0 ${width} ${chartHeight}" preserveAspectRatio="xMinYMin meet">${bars}</svg></div>`;
    }
    function flattenSemantic(semantic) {
        const groups = [];
        function walk(value, path) {
            if (Array.isArray(value)) {
                if (value.length && value.every(item => item && typeof item === "object")) {
                    value.forEach((item, index) => walk(item, [...path, String(index + 1)]));
                } else if (value.length) add(path, value.map(formatValue).filter(Boolean).join(", "));
                return;
            }
            if (!value || typeof value !== "object") { if (!isEmpty(value)) add(path, formatValue(value)); return; }
            Object.entries(value).forEach(([key, item]) => {
                if (["evidence", "candidates"].includes(key)) return;
                walk(item, [...path, key]);
            });
        }
        function add(path, value) {
            if (!value) return;
            const groupName = path.length > 1 ? humanize(path[0]) : "Document";
            let group = groups.find(item => item.name === groupName);
            if (!group) { group = { name: groupName, items: [] }; groups.push(group); }
            group.items.push({ key: path.slice(1).map(humanize).filter(part => !/^\d+$/.test(part)).join(" · ") || humanize(path[0]), value, path: path.join(".") });
        }
        walk(semantic, []);
        return groups;
    }
    function renderInfoGrid(id, items) {
        const container = byId(id);
        container.innerHTML = items.map(item => `<button type="button" class="info-item" data-field-path="${escapeHtml(item.path)}"><span>${escapeHtml(item.key)}</span><strong>${escapeHtml(item.value)}</strong></button>`).join("");
        container.querySelectorAll("[data-field-path]").forEach(button => button.addEventListener("click", () => showEvidence(button.dataset.fieldPath)));
    }
    function renderTables(tables) {
        const container = byId("generic-tables-container");
        byId("table-count").textContent = tables.length;
        byId("tables-section").classList.toggle("hidden", !tables.length);
        container.innerHTML = tables.map((table, index) => {
            const columns = table.columns || [], rows = table.rows || [];
            const headers = columns.length ? `<thead><tr>${columns.map(column => `<th>${escapeHtml(formatValue(column))}</th>`).join("")}</tr></thead>` : "";
            const body = rows.map(row => `<tr>${(Array.isArray(row) ? row : [row]).map(cell => `<td>${escapeHtml(formatValue(cell))}</td>`).join("")}</tr>`).join("");
            const metadata = [table.page ? `Page ${table.page}` : "", table.confidence != null ? `${Math.round(table.confidence * 100)}% confidence` : ""].filter(Boolean).join(" · ");
            return `<details class="table-disclosure"><summary><span>${escapeHtml(table.title || `Table ${index + 1}`)}</span><small>${escapeHtml(metadata)}</small></summary><div class="table-scroll"><table class="generic-doc-table">${headers}<tbody>${body || `<tr><td>No rows reported.</td></tr>`}</tbody></table></div></details>`;
        }).join("");
    }
    function renderValidation(validation) {
        const checks = validation.checks || [], section = byId("validation-section");
        section.classList.toggle("hidden", !checks.length && !validation.status);
        byId("validation-summary").textContent = validation.status ? humanize(validation.status) : "";
        byId("validation-checks-container").innerHTML = checks.map(check => {
            const state = String(check.status || "unknown").toLowerCase();
            const detail = check.details ? `<details class="check-details"><summary>Details</summary><pre>${escapeHtml(JSON.stringify(check.details, null, 2))}</pre></details>` : "";
            return `<article class="validation-item ${escapeHtml(state)}"><span class="validation-icon" aria-hidden="true">${state === "passed" ? "✓" : state === "warning" ? "!" : state === "conflict" || state === "failed" ? "×" : "·"}</span><div><strong>${escapeHtml(humanize(check.name || "Check"))}</strong><p>${escapeHtml(check.message || "")}</p>${detail}</div><span class="validation-state">${escapeHtml(humanize(state))}</span></article>`;
        }).join("");
    }
    function renderOther(normalized, semantic, processingError) {
        const sections = normalized.sections || [], fields = normalized.fields || [], visuals = normalized.visual_elements || [];
        const dedupe = (items, primary, id) => { const known=new Set((primary||[]).map(item=>item?.[id]).filter(Boolean)); return (items||[]).filter(item=>!item?.[id]||!known.has(item[id])); };
        const addFields=dedupe(normalized.additional_fields,fields,"field_id"), addTables=dedupe(normalized.additional_tables,normalized.tables,"table_id"), addSections=dedupe(normalized.additional_sections,sections,"section_id"), addElements=dedupe(normalized.additional_elements,visuals,"element_id");
        const unmapped=normalized.unmapped_blocks||[], pageTexts=(normalized.pages||[]).filter(page=>page.full_text);
        const additionalCount=addFields.length+addTables.length+addSections.length+addElements.length+unmapped.length+pageTexts.length;
        const hasOther = sections.length || fields.length || visuals.length || additionalCount || processingError;
        byId("other-section").classList.toggle("hidden", !hasOther);
        byId("other-count").textContent = `${sections.length + fields.length + visuals.length + additionalCount}`;
        byId("generic-sections-container").innerHTML = sections.length ? `<h4>Detected sections</h4>${sections.map(section => `<details class="other-disclosure"><summary>${escapeHtml(section.title || "Section")} <small>${escapeHtml([section.page && `Page ${section.page}`, section.type].filter(Boolean).join(" · "))}</small></summary><pre>${escapeHtml(section.content || "")}</pre></details>`).join("")}` : "";
        byId("generic-fields-container").innerHTML = fields.length ? `<h4>Detected fields</h4>${renderGenericFields(fields)}` : "";
        byId("generic-visuals-container").innerHTML = visuals.length ? `<h4>Detected elements</h4>${visuals.map(visual => `<details class="other-disclosure"><summary>${escapeHtml(humanize(visual.type || "Element"))} <small>Page ${escapeHtml(visual.page || "—")}</small></summary><pre>${escapeHtml(JSON.stringify(visual, null, 2))}</pre></details>`).join("")}` : "";
        byId("additional-data-container").innerHTML = `${processingError ? `<div class="error-inline"><strong>Processing error</strong><p>${escapeHtml(processingError)}</p></div>` : ""}${addFields.length ? `<h4>Additional extracted fields</h4>${renderGenericFields(addFields)}` : ""}${addTables.length ? `<h4>Additional tables</h4>${renderTablesMarkup(addTables)}` : ""}${addSections.length ? `<h4>Additional sections</h4>${addSections.map(section => `<details class="other-disclosure"><summary>${escapeHtml(section.title || "Section")} · Page ${escapeHtml(section.page || "—")}</summary><pre>${escapeHtml(section.content || "")}</pre></details>`).join("")}` : ""}${addElements.length ? `<h4>Additional visual elements</h4>${addElements.map(element => `<details class="other-disclosure"><summary>${escapeHtml(humanize(element.type || "Element"))} · Page ${escapeHtml(element.page || "—")}</summary><pre>${escapeHtml(JSON.stringify(element, null, 2))}</pre></details>`).join("")}` : ""}${unmapped.length ? `<h4>Unmapped OCR blocks</h4>${unmapped.map((block,index)=>`<details class="other-disclosure"><summary>Block ${index+1} · Page ${escapeHtml(block.page || "—")}</summary><pre>${escapeHtml(JSON.stringify(block,null,2))}</pre></details>`).join("")}` : ""}${pageTexts.length ? `<h4>Full page OCR text</h4>${pageTexts.map(page=>`<details class="other-disclosure"><summary>Page ${escapeHtml(page.page_number)} · ${escapeHtml(page.source_filename||page.source_id||"")}</summary><pre>${escapeHtml(page.full_text)}</pre></details>`).join("")}` : ""}`;
    }
    function renderGenericFields(fields) {
        return `<div class="table-scroll"><table class="generic-doc-table"><thead><tr><th>Original label</th><th>Value</th><th>Page</th><th>OCR confidence</th><th>Mapping</th></tr></thead><tbody>${fields.map(field => { const source=field.source||{}, sourceId=source.source_id||field.source_id, sourcePage=source.source_page_number??field.source_page_number; const mapped=sourceId&&sourcePage!=null ? activeDoc?.semantic?.evidence?.find(item=>item.source_label===field.label&&item.source_id===sourceId&&Number(item.source_page_number)===Number(sourcePage)) : null; const local=/[\u0900-\u0D7F]/u.test(String(field.label||"")); const mapping=mapped ? displayLabel(mapped.canonical_field || mapped.field) : local ? "Needs review · original local label" : "Unmapped"; return `<tr><td lang="und">${escapeHtml(field.label || field.field_id || "Field")}</td><td>${escapeHtml(formatValue(field.value))}</td><td>${escapeHtml(field.page || "")}</td><td>${field.confidence == null ? "Not reported" : escapeHtml(`${Math.round(field.confidence*100)}%`)}</td><td>${escapeHtml(mapping)}</td></tr>`; }).join("")}</tbody></table></div>`;
    }
    function renderTablesMarkup(tables) {
        return tables.map((table, index) => {
            const columns = table.columns || table.headers || [], rows = table.rows || [];
            return `<details class="other-disclosure"><summary>${escapeHtml(table.title || `Table ${index+1}`)} · Page ${escapeHtml(table.page || "—")}</summary><div class="table-scroll"><table class="generic-doc-table">${columns.length ? `<thead><tr>${columns.map(column => `<th>${escapeHtml(formatValue(column))}</th>`).join("")}</tr></thead>` : ""}<tbody>${rows.map(row => `<tr>${(Array.isArray(row)?row:[row]).map(cell=>`<td>${escapeHtml(formatValue(cell))}</td>`).join("")}</tr>`).join("")}</tbody></table></div></details>`;
        }).join("");
    }

    function findEvidence(path) {
        const list = activeDoc?.semantic?.evidence || [];
        return utils.getEvidence(list, path);
    }
    function showEvidence(path, encoded = "") {
        let matches = [];
        try { matches = encoded ? JSON.parse(decodeURIComponent(encoded)) : findEvidence(path); } catch { matches = findEvidence(path); }
        const backdrop = byId("popover-backdrop"), popover = byId("evidence-popover");
        byId("evidence-title").textContent = humanize(path.split(".").slice(-1)[0]);
        byId("evidence-content").innerHTML = matches.length ? matches.map(item => `<dl class="evidence-list">${[
            ["Canonical field", item.field || path], ["Original label", item.source_label || "Not provided"], ["Source", item.source_page_number ? `Page ${item.source_page_number}${item.source_id ? ` · ${item.source_id}` : ""}` : item.page ? `Page ${item.page}${item.source_id ? ` · ${item.source_id}` : ""}` : "Not reported"], ["Table", item.source_table || item.table || "Not reported"], ["OCR text", item.source_text || item.text || "Not reported"], ["OCR confidence", item.confidence == null ? "Not reported" : `${Math.round(item.confidence * 100)}%`], ["Review state", item.needs_review ? "Needs review" : "Not assessed"], ["Extracted value", formatValue(item.original_value ?? item.value)], ["Normalized value", formatValue(item.value)], ["Bounding box", item.bbox ? JSON.stringify(item.bbox) : "Not reported"]
        ].map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl>`).join("") : `<p class="subtle-label">The API did not return source evidence for this field.</p>`;
        if (matches[0]?.page) setViewerPage(matches[0].page, matches[0].bbox, matches[0]);
        backdrop.classList.remove("hidden"); popover.classList.remove("hidden");
    }
    function closeEvidence() { byId("evidence-popover").classList.add("hidden"); byId("popover-backdrop").classList.add("hidden"); }
    byId("close-evidence").addEventListener("click", closeEvidence);
    byId("popover-backdrop").addEventListener("click", closeEvidence);
    document.addEventListener("keydown", event => { if (event.key === "Escape") closeEvidence(); });

    let viewerPages = [], viewerPageIndex = 0, viewerScale = 1, evidenceBox = null;
    function renderDocumentViewer(data) {
        const section = byId("document-viewer-section"), pages = data.document?.pages || [], sources = data.raw_ocr?.sources || [];
        const rawPages = data.raw_ocr?.pages || [];
        viewerPages = pages.map((page, index) => {
            const rawPage = rawPages.find(candidate => candidate.source_id === page.source_id && candidate.page_number === page.page_number) || rawPages[index] || {};
            return { ...page, page_number:page.page_number ?? rawPage.page_number ?? index+1, order: page.page_order || index + 1, source_id: page.source_id || rawPage.source_id || sources[0]?.source_id, width: page.width || rawPage.result?.width || rawPage.width, height: page.height || rawPage.result?.height || rawPage.height };
        });
        if (!viewerPages.length) viewerPages = rawPages.map((page, index) => ({ page_number:page.page_number || index+1, page_order:page.page_order || index+1, source_id:page.source_id || sources[0]?.source_id, width:page.result?.width || page.width, height:page.result?.height || page.height }));
        section.classList.toggle("hidden", !viewerPages.length && !sources.length);
        if (!viewerPages.length) return;
        viewerPageIndex = 0;
        renderViewerPage();
        const thumbnails = byId("viewer-thumbnails");
        thumbnails.innerHTML = viewerPages.map((page, index) => `<button type="button" class="thumbnail-button" data-page-index="${index}">Page ${index+1}<small>${escapeHtml(page.source_filename || sources.find(source => source.source_id === page.source_id)?.filename || "Source")}</small></button>`).join("");
        thumbnails.querySelectorAll("[data-page-index]").forEach(button => button.addEventListener("click", () => { viewerPageIndex = Number(button.dataset.pageIndex); renderViewerPage(); }));
    }
    function renderViewerPage() {
        const page = viewerPages[viewerPageIndex]; if (!page) return;
        byId("viewer-page-label").textContent = `Page ${viewerPageIndex+1} of ${viewerPages.length}`;
        byId("viewer-prev").disabled = viewerPageIndex === 0; byId("viewer-next").disabled = viewerPageIndex === viewerPages.length-1;
        const image = byId("document-preview"), sourceId = page.source_id || activeDoc?.raw_ocr?.sources?.[0]?.source_id;
        const previewUrl = `/api/documents/${encodeURIComponent(activeDoc.document_id)}/preview?source_id=${encodeURIComponent(sourceId)}&page=${encodeURIComponent(page.page_number || page.order || viewerPageIndex+1)}`;
        image.hidden = false;
        if (image.dataset.previewUrl !== previewUrl) { image.dataset.previewUrl = previewUrl; image.src = previewUrl; }
        image.onerror = () => { byId("viewer-empty").textContent = "The source page preview could not be rendered."; byId("viewer-empty").classList.remove("hidden"); };
        image.onload = () => { byId("viewer-empty").classList.add("hidden"); if(evidenceBox)positionEvidence(evidenceBox); };
        image.style.transform = `scale(${viewerScale})`;
        if (evidenceBox) requestAnimationFrame(() => positionEvidence(evidenceBox));
        else byId("bbox-highlight").classList.add("hidden");
    }
    function setViewerPage(pageNumber, bbox, evidence = {}) {
        const exact = viewerPages.findIndex(page => Number(page.page_number) === Number(pageNumber) && (!evidence.source_id || page.source_id === evidence.source_id));
        const index = exact >= 0 ? exact : viewerPages.findIndex(page => Number(page.page_order) === Number(pageNumber));
        if (index >= 0) { viewerPageIndex = index; renderViewerPage(); }
        evidenceBox = bbox ? { bbox, pageIndex: viewerPageIndex } : null;
        if (!evidenceBox) { byId("bbox-highlight").classList.add("hidden"); return; }
        requestAnimationFrame(() => positionEvidence(evidenceBox));
    }
    function positionEvidence(evidence) {
        if (!evidence || evidence.pageIndex !== viewerPageIndex) return;
        const frame = byId("viewer-frame"), image = byId("document-preview"), highlight = byId("bbox-highlight");
        let contentRect, sourceWidth, sourceHeight;
        if (!image.hidden && image.complete) {
            const frameRect=frame.getBoundingClientRect(), imageRect=image.getBoundingClientRect(), naturalW=image.naturalWidth, naturalH=image.naturalHeight;
            const containScale=Math.min(imageRect.width/naturalW,imageRect.height/naturalH);
            const width=naturalW*containScale,height=naturalH*containScale;
            contentRect={left:imageRect.left+(imageRect.width-width)/2,top:imageRect.top+(imageRect.height-height)/2,width,height};
            const page=viewerPages[viewerPageIndex]; sourceWidth=page?.width||naturalW; sourceHeight=page?.height||naturalH;
        } else return;
        const mapped=utils.mapBBox(evidence.bbox,sourceWidth,sourceHeight,contentRect,frame.getBoundingClientRect());
        if(!mapped)return;
        const cssPx = value => `${Math.round(value * 100) / 100}px`;
        highlight.style.left=cssPx(mapped.left+frame.scrollLeft); highlight.style.top=cssPx(mapped.top+frame.scrollTop); highlight.style.width=cssPx(mapped.width); highlight.style.height=cssPx(mapped.height); highlight.classList.remove("hidden");
    }
    byId("viewer-prev").addEventListener("click", () => { viewerPageIndex=Math.max(0,viewerPageIndex-1); renderViewerPage(); });
    byId("viewer-next").addEventListener("click", () => { viewerPageIndex=Math.min(viewerPages.length-1,viewerPageIndex+1); renderViewerPage(); });
    byId("viewer-zoom-in").addEventListener("click", () => { viewerScale=Math.min(2.5,viewerScale+.15); renderViewerPage(); });
    byId("viewer-zoom-out").addEventListener("click", () => { viewerScale=Math.max(.5,viewerScale-.15); renderViewerPage(); });

    function showJson(which) {
        if (!activeDoc) return;
        const data = which === "raw" ? activeDoc.raw_ocr : which === "normalized" ? activeDoc.document : activeDoc.semantic;
        byId("json-title").textContent = ({ raw: "Raw IndicOCR JSON", normalized: "Normalized document JSON", semantic: "Semantic JSON" })[which];
        byId("json-code-block").textContent = JSON.stringify(data ?? {}, null, 2);
        byId("json-display-wrapper").classList.remove("hidden");
        byId("json-display-wrapper").scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
    function downloadJson() {
        if (!activeDoc) return;
        const url = URL.createObjectURL(new Blob([JSON.stringify({ raw_ocr: activeDoc.raw_ocr, normalized_document: activeDoc.document, semantic: activeDoc.semantic, validation: activeDoc.validation }, null, 2)], { type: "application/json" }));
        const link = document.createElement("a");
        link.href = url; link.download = `${activeDoc.document_id || "smart-utility-document"}.json`; link.click();
        URL.revokeObjectURL(url);
    }
    }
    return { init, getEvidence: utils.getEvidence, payable: utils.payable, formatCurrency: utils.formatCurrency, formatField: utils.formatField, mapBBox: utils.mapBBox, flattenSemanticFields:utils.flattenFields };
});
