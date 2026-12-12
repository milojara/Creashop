        // CONFIGURACIÓN CENTRAL DE LA ARQUITECTURA
        const CLOUD_NAME = "kuiqhywf"; 
        const UPLOAD_PRESET = "creashop_fotos"; 
        const LOGO_CREASHOP_URL = "https://res.cloudinary.com/kuiqhywf/image/upload/v1782980596/Untitled_design_eevo5x.jpg"; 
        
        // CONFIGURACIÓN EMAILJS
        const EMAILJS_PUBLIC_KEY = "tSIV2nQhRXxt4vTB0";
        const EMAILJS_SERVICE_ID = "service_5jct52u";
        const EMAILJS_TEMPLATE_ID = "template_lnkibuw";

        // Inicialización nativa EmailJS
        (function() { emailjs.init(EMAILJS_PUBLIC_KEY); })();

        let allProducts = [];
        let currentSaleId = null, currentSaleItem = null, currentSaleCostRaw = 0, currentSaleSuggestedRaw = 0;
        let generatedPDFBlobUrl = null, currentReciboUrl = null, currentSalePhone = '', currentSaleClient = '', currentSaleProduct = ''; 

        function formatMoneyLive(input) {
            let val = input.value.replace(/\D/g, "");
            if(val === "") { input.value = ""; return; }
            input.value = new Intl.NumberFormat('es-CO').format(val);
        }
        function formatNumberToCOP(val) { return new Intl.NumberFormat('es-CO').format(val); }

        function generateSKU() {
            // El SKU consecutivo (TR001, TR002…) lo asigna el servidor al guardar.
            document.getElementById('sku').value = '';
        }

        function openModal(id, brand, product, suggested, cost) {
            currentSaleId = id; currentSaleItem = `${brand} - ${product}`; currentSaleCostRaw = cost; currentSaleSuggestedRaw = suggested;
            document.getElementById('modal-product-name').innerText = currentSaleItem;
            document.getElementById('modal-product-suggested').innerText = `Precio Sugerido: $ ${formatNumberToCOP(suggested)}`;
            document.getElementById('sale-price').value = formatNumberToCOP(suggested);
            document.getElementById('sell-modal').classList.remove('hidden'); document.getElementById('sell-modal').classList.add('flex');
        }
        function closeModal() {
            document.getElementById('sell-modal').classList.add('hidden'); document.getElementById('sell-modal').classList.remove('flex');
            ['client-name','client-phone','client-email','client-id','sale-price'].forEach(id => document.getElementById(id).value = '');
        }

        function showSuccessModal(pdfUrl) {
            generatedPDFBlobUrl = pdfUrl;
            document.getElementById('success-modal').classList.replace('hidden', 'flex');
        }
        function closeSuccessModal() {
            document.getElementById('success-modal').classList.replace('flex', 'hidden');
        }
        
        // Evento para el botón de ver el PDF
        document.getElementById('btn-view-pdf').addEventListener('click', () => {
            const u = generatedPDFBlobUrl || currentReciboUrl; if(u) window.open(u, '_blank');
        });

        function openCrmDatabase() { document.getElementById('crm-modal').classList.replace('hidden', 'flex'); }
        function closeCrmModal() { document.getElementById('crm-modal').classList.replace('flex', 'hidden'); }

        // MOTOR DE SUBIDA DE IMÁGENES CLOUDINARY
        async function uploadToCloudinary(fileInput, hiddenInputId, textId, previewId) {
            const file = fileInput.files[0];
            if (!file) return;

            const labelText = document.getElementById(textId);
            const previewBox = document.getElementById(previewId);
            labelText.innerText = "⏳ Optimizando..."; labelText.classList.add("text-indigo-400", "animate-pulse");

            const formData = new FormData(); formData.append("file", file); formData.append("upload_preset", UPLOAD_PRESET);
            try {
                const response = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`, { method: "POST", body: formData });
                const data = await response.json();
                if (data.secure_url) {
                    const optimizedUrl = data.secure_url.replace("/image/upload/", "/image/upload/c_fill,g_center,w_1080,h_1080,q_auto,f_auto/");
                    document.getElementById(hiddenInputId).value = optimizedUrl;
                    labelText.innerText = "✅ Foto Vinculada"; labelText.classList.remove("text-indigo-400", "animate-pulse"); labelText.classList.add("text-emerald-400");
                    previewBox.style.backgroundImage = `url('${optimizedUrl}')`; previewBox.classList.remove("hidden");
                } else { throw new Error("Estructura de respuesta inválida"); }
            } catch (err) {
                console.error(err); labelText.innerText = "❌ Error de subida"; alert("Error al conectar con Cloudinary.");
            }
        }

        // ── TRM OFICIAL (Superfinanciera) + MARGEN DE PROTECCIÓN ───────
        const TRM_BASE_FALLBACK = 3507; // solo si no hay conexión
        function pintarTRMLabel(txt, conRestaurar) {
            const l = document.getElementById('trm-label'); if (!l) return;
            l.innerHTML = txt + (conRestaurar ? ' · <a href="#" id="trm-restaurar" class="underline text-amber-400">usar oficial</a>' : '');
            const r = document.getElementById('trm-restaurar');
            if (r) r.onclick = (e) => { e.preventDefault(); localStorage.removeItem('trmManual'); fetchTRM(); };
        }
        // TRM base × (1 + margen%) = TRM que usa la calculadora
        window.aplicarBufferTRM = function(desdeUsuario) {
            const base = parseFloat(document.getElementById('trm-base').value) || 0;
            const pct = parseFloat(document.getElementById('trm-pct').value);
            const total = Math.round(base * (1 + (isNaN(pct) ? 12 : pct) / 100));
            document.getElementById('trm-buffer').value = total || '';
            if (desdeUsuario === true && base > 0) { localStorage.setItem('trmManual', base); pintarTRMLabel('TRM manual guardada', true); }
            calcularCostoCOP();
        };
        async function fetchTRM() {
            const baseEl = document.getElementById('trm-base');
            const pctGuardado = parseFloat(localStorage.getItem('trmPct'));
            if (pctGuardado >= 0) document.getElementById('trm-pct').value = pctGuardado;
            const manual = parseFloat(localStorage.getItem('trmManual'));
            if (manual > 0) { baseEl.value = manual; pintarTRMLabel('TRM manual guardada', true); aplicarBufferTRM(); return; }
            let usdCop = null, fuente = '';
            try {
                const r = await fetch('https://www.datos.gov.co/resource/32sa-8pi3.json?$order=vigenciadesde%20DESC&$limit=1');
                const d = await r.json();
                if (d[0] && parseFloat(d[0].valor) > 0) {
                    usdCop = parseFloat(d[0].valor);
                    fuente = 'TRM oficial ' + new Date(d[0].vigenciadesde).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
                }
            } catch(e) {}
            if (!usdCop) {
                try {
                    const r = await fetch('https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json');
                    const d = await r.json();
                    if (d.usd && d.usd.cop) { usdCop = d.usd.cop; fuente = 'Dólar de mercado (no oficial)'; }
                } catch(e) {}
            }
            if (usdCop) { baseEl.value = Math.round(usdCop * 100) / 100; pintarTRMLabel(fuente, false); }
            else { baseEl.value = TRM_BASE_FALLBACK; pintarTRMLabel('Sin conexión: ajústala a mano', false); }
            aplicarBufferTRM();
        }
        // Editar la TRM o el % a mano los guarda hasta pulsar "usar oficial"
        document.getElementById('trm-base').addEventListener('change', () => aplicarBufferTRM(true));
        document.getElementById('trm-pct').addEventListener('change', (e) => { const v = parseFloat(e.target.value); if (v >= 0) localStorage.setItem('trmPct', v); });
        fetchTRM();

        // ── CALCULADORA USD → COP ──────────────────────────────────────
        function calcularCostoCOP() {
            const usd = parseFloat(document.getElementById('usd-price').value) || 0;
            const trm = parseFloat(document.getElementById('trm-buffer').value) || 0;
            if (usd > 0 && trm > 0) {
                const cop = Math.round(usd * trm);
                document.getElementById('cost').value = formatNumberToCOP(cop);
                document.getElementById('calc-result').classList.remove('hidden');
                sugerirPrecio(cop);
            }
            calcularMargen();
        }

        // ── TABLA DE COSTEO POR RANGOS ──────────────────────────────
        // El rango se elige manualmente en el desplegable, pero al ingresar
        // el costo se preselecciona el tramo que normalmente le corresponde.
        function tierPorDefecto(cost) {
            if (cost < 80000)   return '2.0';
            if (cost < 200000)  return '1.85';
            if (cost < 400000)  return '1.7';
            if (cost < 700000)  return '1.55';
            return '1.4';
        }

        function sugerirPrecio(cost) {
            const box = document.getElementById('price-suggest');
            if (!cost || cost <= 0) { box.classList.add('hidden'); return; }
            box.classList.remove('hidden');
            // preselecciona el tramo sugerido por el costo, sin bloquear el cambio manual
            const sel = document.getElementById('ps-tier');
            if (!sel.dataset.touched) sel.value = tierPorDefecto(cost);
            aplicarTier();
        }

        function aplicarTier() {
            const costRaw = document.getElementById('cost').value.replace(/\./g, '');
            const cost = parseInt(costRaw) || 0;
            if (cost <= 0) return;
            const sel = document.getElementById('ps-tier');
            sel.dataset.touched = '1';
            const mult = parseFloat(sel.value);
            const suggested = Math.round(cost * mult / 500) * 500;
            const margin = ((suggested - cost) / suggested * 100).toFixed(0);
            const profit = suggested - cost;
            document.getElementById('ps-price').textContent = '$ ' + formatNumberToCOP(suggested);
            document.getElementById('ps-margin').textContent = margin + '% · $ ' + formatNumberToCOP(profit) + '/u';
            // aviso si el tramo elegido no coincide con el que sugiere el costo
            const hint = document.getElementById('ps-hint');
            hint.classList.toggle('hidden', sel.value === tierPorDefecto(cost));
            document.getElementById('ps-use').onclick = () => {
                document.getElementById('suggested-price').value = formatNumberToCOP(suggested);
                calcularMargen();
            };
        }

        function calcularMargen() {
            const costRaw = document.getElementById('cost').value.replace(/\./g, '');
            const priceRaw = document.getElementById('suggested-price').value.replace(/\./g, '');
            const cost = parseInt(costRaw) || 0;
            const price = parseInt(priceRaw) || 0;
            const preview = document.getElementById('margin-preview');
            if (cost > 0 && price > 0) {
                const margin = ((price - cost) / price * 100).toFixed(1);
                const profit = price - cost;
                const valueEl = document.getElementById('margin-preview-value');
                valueEl.textContent = margin + '%';
                document.getElementById('margin-preview-cop').textContent = '$ ' + formatNumberToCOP(profit) + ' / unidad';
                if (margin >= 40) valueEl.className = 'text-sm font-black text-emerald-400';
                else if (margin >= 25) valueEl.className = 'text-sm font-black text-amber-400';
                else valueEl.className = 'text-sm font-black text-red-400';
                preview.classList.remove('hidden');
            } else {
                preview.classList.add('hidden');
            }
        }

        const visibles = () => allProducts.filter(p => !p.archivado);

        function updateFilterOptions() {
            const brandSelect = document.getElementById('filter-brand');
            const importSelect = document.getElementById('filter-import');
            const curBrand = brandSelect.value, curImp = importSelect.value;
            const brands = new Set(), imports = new Set();
            visibles().forEach(p => { if(p.brand) brands.add(p.brand); if(p.importNo) imports.add(p.importNo); });
            brandSelect.innerHTML = '<option value="">Todas las Marcas</option>'; brands.forEach(b => brandSelect.innerHTML += `<option value="${b}">${b}</option>`);
            importSelect.innerHTML = '<option value="">Todas las Importaciones</option>'; imports.forEach(i => importSelect.innerHTML += `<option value="${i}">${i}</option>`);
            brandSelect.value = curBrand; importSelect.value = curImp;
        }

        const CANALES = [['instagram','IG'],['tiktok','TT'],['marketplace','MKT']];

        function applyFilters() {
            const search = document.getElementById('search-bar').value.toLowerCase().trim();
            const brandF = document.getElementById('filter-brand').value, stockF = document.getElementById('filter-stock').value, impF = document.getElementById('filter-import').value;
            const filtered = visibles().filter(p => {
                const textM = (p.product||'').toLowerCase().includes(search) || (p.brand||'').toLowerCase().includes(search) || (p.sku||'').toLowerCase().includes(search);
                const stock = p.qty - (p.sold||0);
                return textM && (brandF === "" || p.brand === brandF) && (impF === "" || p.importNo === impF) &&
                       (stockF === "" || (stockF === "disponible" && stock > 0) || (stockF === "bajo" && stock <= 2 && stock > 0) || (stockF === "agotado" && stock <= 0));
            });
            const tbody = document.getElementById('excel-tbody'); tbody.innerHTML = "";
            filtered.forEach(p => {
                const sold = p.sold || 0, stock = p.qty - sold;
                let stockBadgeColor = "text-emerald-400 bg-emerald-950/30", rowBg = "hover:bg-slate-750/40";
                if(stock <= 2 && stock > 0) { stockBadgeColor = "text-amber-400 bg-amber-950/50 font-bold animate-pulse"; rowBg = "bg-amber-950/10 hover:bg-amber-950/20"; }
                else if(stock <= 0) { stockBadgeColor = "text-red-400 bg-red-950/50 line-through"; rowBg = "bg-red-950/10 hover:bg-red-950/20 opacity-60"; }
                const pub = p.publicadoEn || [];
                const chips = CANALES.map(([k,l]) => `<button onclick="window.togglePub('${p.id}','${k}')" class="text-[9px] font-black px-1.5 py-0.5 rounded border ${pub.includes(k) ? 'bg-emerald-900/60 text-emerald-300 border-emerald-700' : 'text-slate-500 border-slate-700 hover:text-white'}" title="Publicado en ${k}">${l}</button>`).join(' ');
                const badges = (p.condition && p.condition !== 'nuevo' ? `<span class="text-[9px] font-black uppercase bg-amber-900/50 text-amber-300 px-1.5 py-0.5 rounded ml-1">${p.condition}</span>` : '') + (p.costoPendiente ? `<span class="text-[9px] font-black bg-red-900/50 text-red-300 px-1.5 py-0.5 rounded ml-1">⚠ costo pendiente</span>` : '');
                const m = (!p.costoPendiente && p.cost > 0 && p.suggestedPrice > 0) ? ((p.suggestedPrice - p.cost) / p.suggestedPrice * 100).toFixed(1) : null;
                const mc = m === null ? 'text-slate-600' : m >= 40 ? 'text-emerald-400' : m >= 25 ? 'text-amber-400' : 'text-red-400';
                const safe = (t) => String(t||'').replace(/'/g,"\\'").replace(/"/g,'&quot;');
                tbody.innerHTML += `<tr class="${rowBg} transition-colors">
                    <td class="p-3 text-center font-mono font-bold text-indigo-400">${p.sku}</td>
                    <td class="p-3 font-black text-white">${p.brand}</td>
                    <td class="p-3 text-slate-200 min-w-[170px] font-bold">${p.product}${badges}<div class="mt-1 flex gap-1">${chips}</div></td>
                    <td class="p-3 text-center font-semibold text-slate-400">${p.importNo}</td>
                    <td class="p-3 text-center text-blue-400 font-bold bg-blue-950/10">${p.qty}</td>
                    <td class="p-3 text-center text-orange-400 font-bold bg-orange-950/10">${sold}</td>
                    <td class="p-3 text-center font-black ${stockBadgeColor}">${stock}</td>
                    <td class="p-3 text-right text-slate-400 font-mono">${p.costoPendiente ? '—' : (p.cost > 0 ? '$ ' + formatNumberToCOP(p.cost) : '<span class="text-[10px] text-slate-500">recibido</span>')}</td>
                    <td class="p-3 text-right text-indigo-300 font-mono font-bold">$ ${formatNumberToCOP(p.suggestedPrice)}</td>
                    <td class="p-3 text-center font-black ${mc}">${m === null ? '—' : m + '%'}</td>
                    <td class="p-3 text-center">
                        <div class="flex items-center justify-center gap-2">
                            ${stock > 0 ? `<button onclick="openModal('${p.id}', '${safe(p.brand)}', '${safe(p.product)}', ${p.suggestedPrice}, ${p.cost||0})" class="bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1.5 rounded-lg text-[11px] font-black transition-all shadow-md">VENDER</button>` : `<span class="text-[10px] font-bold text-red-500 bg-red-950/40 px-2 py-1 rounded">AGOTADO</span>`}
                            <button onclick="window.editarProducto('${p.id}')" class="bg-slate-900 text-slate-300 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border border-slate-700 hover:text-white">EDITAR</button>
                            <button onclick="window.deleteProduct('${p.id}')" class="bg-slate-900 text-slate-400 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border border-slate-700 hover:text-red-400">ARCHIVAR</button>
                        </div>
                    </td>
                </tr>`;
            });
        }
