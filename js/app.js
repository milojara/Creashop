        import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
        import { getFirestore, collection, addDoc, onSnapshot, doc, updateDoc, deleteDoc, query, orderBy, runTransaction, arrayUnion, arrayRemove } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
        import { crearPDF, enmascararCedula } from "./pdf.js";
        import { getAuth, onAuthStateChanged, signInWithPopup, signInWithRedirect, getRedirectResult, signInWithEmailAndPassword, GoogleAuthProvider, signOut } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

        const firebaseConfig = { apiKey: "AIzaSyBCw5JSzi4BZoVv169ufv3dbXJA4muJ_Aw", authDomain: "creashop-manager.firebaseapp.com", projectId: "creashop-manager", storageBucket: "creashop-manager.firebasestorage.app", messagingSenderId: "471916455791", appId: "1:471916455791:web:e21e1d9b53064aa5e56a9a" };

        // ── CORREOS AUTORIZADOS (agrega aquí cuando necesites más) ──────
        const ALLOWED_EMAILS = ['hccreativo@gmail.com', 'saritabolivarfoto@gmail.com', 'daniela.mariaca@gmail.com'];

        const app = initializeApp(firebaseConfig);
        const db = getFirestore(app);
        const auth = getAuth(app);
        const provider = new GoogleAuthProvider();

        // ── CONTROL DE ACCESO ──────────────────────────────────────────
        const loginScreen = document.getElementById('login-screen');
        const mainApp = document.querySelector('.max-w-7xl');
        const loginError = document.getElementById('login-error');

        function showLoginError(msg) { loginError.textContent = msg; loginError.classList.remove('hidden'); }

        function showApp() {
            loginScreen.classList.add('hidden');
            mainApp.classList.remove('hidden');
            document.getElementById('btn-logout').classList.remove('hidden');
            initFirestoreListeners();
        }

        function hideApp() {
            loginScreen.classList.remove('hidden');
            mainApp.classList.add('hidden');
            document.getElementById('btn-logout').classList.add('hidden');
        }

        onAuthStateChanged(auth, (user) => {
            if (user && ALLOWED_EMAILS.includes(user.email)) { showApp(); }
            else { hideApp(); }
        });

        document.getElementById('btn-google-login').addEventListener('click', async () => {
            loginError.classList.add('hidden');
            try {
                const result = await signInWithPopup(auth, provider);
                if (!ALLOWED_EMAILS.includes(result.user.email)) { await signOut(auth); showLoginError('⛔ Acceso denegado. Este correo no está autorizado.'); }
            } catch(e) {
                // Popup bloqueado/cerrado (común en iPhone/Safari): usar redirección
                if (['auth/popup-blocked','auth/popup-closed-by-user','auth/cancelled-popup-request','auth/operation-not-supported-in-this-environment'].includes(e.code)) {
                    try { await signInWithRedirect(auth, provider); return; } catch(e2) { e = e2; }
                }
                showLoginError('Error al iniciar con Google (' + (e.code || 'desconocido') + '). Intenta de nuevo.');
            }
        });
        getRedirectResult(auth).then(async (r) => {
            if (r && !ALLOWED_EMAILS.includes(r.user.email)) { await signOut(auth); showLoginError('⛔ Acceso denegado. Este correo no está autorizado.'); }
        }).catch((e) => showLoginError('Error al iniciar con Google (' + (e.code || 'desconocido') + ').'));

        document.getElementById('btn-email-login').addEventListener('click', async () => {
            loginError.classList.add('hidden');
            const email = document.getElementById('login-email').value.trim();
            const pass = document.getElementById('login-password').value;
            if (!email || !pass) { showLoginError('Completa ambos campos.'); return; }
            try {
                await signInWithEmailAndPassword(auth, email, pass);
            } catch(e) { showLoginError('Correo o contraseña incorrectos.'); }
        });

        document.getElementById('btn-logout').addEventListener('click', async () => { await signOut(auth); });

        // ── FIRESTORE — solo se inicializa tras autenticación exitosa ──
        let firestoreInitialized = false;
        function initFirestoreListeners() {
            if (firestoreInitialized) return;
            firestoreInitialized = true;

        // ── Utilidades de datos ───────────────────────────────────────
        const pad = (n, w) => String(n).padStart(w, '0');
        const esc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
        const money = (id) => parseInt(document.getElementById(id).value.replace(/\./g, ''));
        // Copia pública del producto SIN costo ni link de proveedor (la lee la tienda)
        const catalogoDe = (p) => ({ sku: p.sku, category: p.category, brand: p.brand, product: p.product, condition: p.condition || 'nuevo', suggestedPrice: p.suggestedPrice, imgUrl1: p.imgUrl1 || '', imgUrl2: p.imgUrl2 || '', imgUrl3: p.imgUrl3 || '', available: Math.max((p.qty || 0) - (p.sold || 0), 0), updatedAt: new Date() });

        // Crea producto + catálogo + SKU consecutivo en una sola operación atómica
        async function crearProducto(d) {
            const pRef = doc(collection(db, 'inventario-pro'));
            const cRef = doc(db, 'contadores', 'main');
            let sku;
            await runTransaction(db, async (tx) => {
                const c = await tx.get(cRef);
                const key = 'sku_' + d.category;
                const n = ((c.exists() ? c.data()[key] : 0) || 0) + 1;
                sku = d.category + pad(n, 3);
                const prod = { ...d, sku, sold: 0, archivado: false, publicadoEn: [], costoPendiente: d.costoPendiente !== undefined ? d.costoPendiente : !(d.cost > 0), timestamp: new Date() };
                tx.set(cRef, { [key]: n }, { merge: true });
                tx.set(pRef, prod);
                tx.set(doc(db, 'catalogo', pRef.id), catalogoDe(prod));
            });
            return sku;
        }

        async function ajustarStock(productId, delta) {
            if (!productId || productId === 'undefined') return;
            const ref = doc(db, 'inventario-pro', productId);
            await runTransaction(db, async (tx) => {
                const s = await tx.get(ref); if (!s.exists()) return;
                const p = s.data(); const sold = Math.max((p.sold || 0) + delta, 0);
                tx.update(ref, { sold });
                if (!p.archivado) tx.set(doc(db, 'catalogo', productId), catalogoDe({ ...p, sold }));
            });
        }

        document.getElementById('btn-save').addEventListener('click', async () => {
            const d = {
                category: document.getElementById('category').value, brand: document.getElementById('brand').value.trim(), product: document.getElementById('product').value.trim(),
                condition: document.getElementById('condition').value, importNo: document.getElementById('import-no').value.trim(), link: document.getElementById('link').value.trim(),
                imgUrl1: document.getElementById('img-url-1').value, imgUrl2: document.getElementById('img-url-2').value, imgUrl3: document.getElementById('img-url-3').value,
                qty: parseInt(document.getElementById('qty').value), cost: money('cost'), suggestedPrice: money('suggested-price')
            };
            if(!d.category || !d.brand || !d.product || !d.importNo || !(d.qty >= 1) || isNaN(d.cost) || !(d.suggestedPrice > 0) || !d.imgUrl1) {
                alert("⚠️ Error: faltan campos obligatorios, la cantidad debe ser 1 o más, o falta la Foto Principal (*)"); return;
            }
            const btn = document.getElementById('btn-save'); btn.disabled = true;
            try {
                const sku = await crearProducto(d);
                ['brand','product','import-no','sku','qty','cost','suggested-price','link', 'img-url-1', 'img-url-2', 'img-url-3'].forEach(id => document.getElementById(id).value = '');
                ['prev-1','prev-2','prev-3'].forEach(id => document.getElementById(id).classList.add("hidden"));
                ['txt-file-1','txt-file-2','txt-file-3'].forEach((id, i) => document.getElementById(id).innerText = i===0 ? "📷 Foto Principal *" : `📷 Foto ${i+1}`);
                document.getElementById('category').value = ""; document.getElementById('condition').value = "nuevo";
                alert(`🎉 Éxito: producto registrado con SKU ${sku}.`);
            } catch (err) { console.error(err); alert("Error al guardar."); }
            finally { btn.disabled = false; }
        });

        // Varias fotos de una vez (máx. 3)
        window.subirVarias = async (input) => {
            const files = [...input.files].slice(0, 3); input.value = '';
            for (let i = 0; i < files.length; i++) await uploadToCloudinary({ files: [files[i]] }, `img-url-${i+1}`, `txt-file-${i+1}`, `prev-${i+1}`);
        };

        // Importar CSV: categoria,marca,producto,condicion,precio_venta_cop,costo_cop,cantidad,importacion,img1,img2,img3,link
        function parseCSV(text) {
            const rows = []; let row = [], cur = '', q = false;
            for (let i = 0; i < text.length; i++) {
                const c = text[i];
                if (q) { if (c === '"') { if (text[i+1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
                else if (c === '"') q = true;
                else if (c === ',') { row.push(cur); cur = ''; }
                else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
                else if (c !== '\r') cur += c;
            }
            if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
            return rows.filter(r => r.some(x => x.trim() !== ''));
        }
        window.importarCSV = async (input) => {
            const file = input.files[0]; if (!file) return; input.value = '';
            const rows = parseCSV((await file.text()).replace(/^﻿/, ''));
            const head = rows.shift().map(h => h.trim().toLowerCase());
            const col = (r, n) => (r[head.indexOf(n)] || '').trim();
            const items = [], errores = [];
            rows.forEach((r, i) => {
                const d = { category: col(r,'categoria').toUpperCase(), brand: col(r,'marca'), product: col(r,'producto'), condition: col(r,'condicion').toLowerCase() || 'nuevo',
                    importNo: col(r,'importacion'), link: col(r,'link'), imgUrl1: col(r,'img1'), imgUrl2: col(r,'img2'), imgUrl3: col(r,'img3'),
                    qty: parseInt(col(r,'cantidad')), cost: parseInt(col(r,'costo_cop').replace(/\D/g,'')) || 0, costoPendiente: col(r,'costo_cop') === '', suggestedPrice: parseInt(col(r,'precio_venta_cop').replace(/\D/g,'')) };
                const mal = [];
                if (!['TR','MI','LU','OT'].includes(d.category)) mal.push('categoría');
                if (!d.brand) mal.push('marca'); if (!d.product) mal.push('producto'); if (!d.importNo) mal.push('importación');
                if (!['nuevo','open box','usado'].includes(d.condition)) mal.push('condición');
                if (!(d.qty >= 1)) mal.push('cantidad'); if (!(d.suggestedPrice > 0)) mal.push('precio de venta'); if (!d.imgUrl1) mal.push('foto principal (img1)');
                if (allProducts.some(p => !p.archivado && p.brand === d.brand && p.product === d.product && p.importNo === d.importNo)) mal.push('ya existe (se omite)');
                if (mal.length) errores.push(`Fila ${i+2} (${d.product || '?'}): ${mal.join(', ')}`); else items.push(d);
            });
            if (!items.length) { alert('No hay filas válidas para importar.\n\n' + errores.join('\n')); return; }
            const sinCosto = items.filter(d => d.costoPendiente).length;
            if (!confirm(`Se importarán ${items.length} producto(s) (${items.reduce((a,d)=>a+d.qty,0)} unidades).` + (sinCosto ? `\n⚠ ${sinCosto} quedan con COSTO PENDIENTE.` : '') + (errores.length ? `\n\nSe omiten ${errores.length}:\n` + errores.join('\n') : '') + '\n\n¿Continuar?')) return;
            let ok = 0;
            for (const d of items) { try { await crearProducto(d); ok++; } catch (e) { console.error(e); } }
            alert(`✅ Importados ${ok} de ${items.length} producto(s).`);
        };

        // ── Editar / archivar ─────────────────────────────────────────
        window.editarProducto = (id) => {
            const p = allProducts.find(x => x.id === id); if (!p) return;
            document.getElementById('ed-id').value = id; document.getElementById('ed-sku').textContent = p.sku;
            document.getElementById('ed-brand').value = p.brand || ''; document.getElementById('ed-product').value = p.product || '';
            document.getElementById('ed-condition').value = p.condition || 'nuevo'; document.getElementById('ed-import').value = p.importNo || '';
            document.getElementById('ed-qty').value = p.qty; document.getElementById('ed-link').value = p.link || '';
            document.getElementById('ed-cost').value = p.costoPendiente ? '' : formatNumberToCOP(p.cost || 0); document.getElementById('ed-price').value = formatNumberToCOP(p.suggestedPrice);
            document.getElementById('ed-msg').classList.add('hidden');
            document.getElementById('edit-modal').classList.replace('hidden', 'flex');
        };
        window.cerrarEdicion = () => document.getElementById('edit-modal').classList.replace('flex', 'hidden');
        window.guardarEdicion = async () => {
            const id = document.getElementById('ed-id').value, msg = document.getElementById('ed-msg');
            const upd = { brand: document.getElementById('ed-brand').value.trim(), product: document.getElementById('ed-product').value.trim(), condition: document.getElementById('ed-condition').value,
                importNo: document.getElementById('ed-import').value.trim(), link: document.getElementById('ed-link').value.trim(),
                qty: parseInt(document.getElementById('ed-qty').value), cost: money('ed-cost') || 0, suggestedPrice: money('ed-price') };
            upd.costoPendiente = document.getElementById('ed-cost').value.trim() === '';   // vacío = pendiente; 0 = recibido sin costo
            if (!upd.brand || !upd.product || !upd.importNo || isNaN(upd.qty) || !(upd.suggestedPrice > 0)) { msg.textContent = 'Revisa marca, producto, importación, cantidad y precio.'; msg.classList.remove('hidden'); return; }
            try {
                await runTransaction(db, async (tx) => {
                    const ref = doc(db, 'inventario-pro', id); const snap = await tx.get(ref); const cur = snap.data();
                    if (upd.qty < (cur.sold || 0)) throw new Error('QTY');
                    tx.update(ref, upd);
                    tx.set(doc(db, 'catalogo', id), catalogoDe({ ...cur, ...upd }));
                });
                window.cerrarEdicion();
            } catch (e) { msg.textContent = e.message === 'QTY' ? 'La cantidad no puede ser menor a lo ya vendido.' : 'No se pudo guardar.'; msg.classList.remove('hidden'); }
        };
        window.togglePub = async (id, canal) => {
            const p = allProducts.find(x => x.id === id); if (!p) return;
            await updateDoc(doc(db, 'inventario-pro', id), { publicadoEn: (p.publicadoEn || []).includes(canal) ? arrayRemove(canal) : arrayUnion(canal) });
        };

        onSnapshot(collection(db, "inventario-pro"), (snapshot) => {
            allProducts = []; snapshot.forEach(d => { const i = d.data(); i.id = d.id; allProducts.push(i); });
            updateFilterOptions(); applyFilters(); recalculateFinancials();
        });

        window.deleteProduct = async (id) => {
            const p = allProducts.find(x => x.id === id); if (!p) return;
            if (!confirm(`¿Archivar "${p.brand} ${p.product}"?\n\nSale de la tabla y de la tienda. Su costo se conserva en la inversión y el historial de ventas no cambia.`)) return;
            try {
                await runTransaction(db, async (tx) => { tx.update(doc(db, 'inventario-pro', id), { archivado: true }); tx.delete(doc(db, 'catalogo', id)); });
            } catch (e) { alert('No se pudo archivar.'); }
        };

        // ── REMISIÓN POR WHATSAPP (editable antes de enviar) ──────────
        window.enviarRemision = (phone, name, product, price, dateStr, reciboId) => {
            let tel = (phone || '').replace(/\D/g, '');
            if (tel.length === 10) tel = '57' + tel; // Colombia
            const msgDefault = `🧾 *Remisión de compra — Creashop*\n\nHola ${name}, ¡gracias por tu compra! 🙌\n\n📦 Producto: ${product}\n💵 Valor: $ ${formatNumberToCOP(price)}\n📅 Fecha: ${dateStr}\n\nCualquier cosa que necesites, aquí estamos. ¡Que lo disfrutes! 🎬\n\n${reciboId ? '🧾 Tu comprobante en PDF: ' + location.origin + '/recibo.html?r=' + reciboId + '\n\n' : ''}— Milo & Sarita, Creashop`;
            document.getElementById('remision-text').value = msgDefault;
            document.getElementById('remision-modal').dataset.tel = tel;
            document.getElementById('remision-modal').classList.remove('hidden');
            document.getElementById('remision-modal').classList.add('flex');
        };
        window.cerrarRemision = () => {
            document.getElementById('remision-modal').classList.add('hidden');
            document.getElementById('remision-modal').classList.remove('flex');
        };
        window.abrirWhatsappRemision = () => {
            const tel = document.getElementById('remision-modal').dataset.tel;
            const txt = encodeURIComponent(document.getElementById('remision-text').value);
            window.open(`https://wa.me/${tel}?text=${txt}`, '_blank');
            window.cerrarRemision();
        };

        window.deleteSale = async (id, productId, reciboId) => {
            if(confirm("⚠ ¿Seguro que quieres borrar este registro de error/prueba? Se reajustará el Dashboard y se DEVOLVERÁ 1 unidad al stock físico.")) {
                try {
                    await deleteDoc(doc(db, "ventas-crm", id));
                    if (reciboId) await deleteDoc(doc(db, "recibos", reciboId));
                    await ajustarStock(productId, -1);
                } catch (e) { alert("Error al borrar la venta."); }
            }
        }

        window.returnSale = async (id, productId, productName, price, reciboId) => {
            const reason = prompt(`🔄 Sistema de Devoluciones de Creashop:\nPor favor escribe la razón de la devolución para el historial de auditoría:`);
            if(reason !== null && reason.trim() !== "") {
                try {
                    await addDoc(collection(db, "devoluciones-crm"), { saleId: id, productId: productId, productName: productName, amountRefunded: price, reason: reason, date: new Date() });
                    await deleteDoc(doc(db, "ventas-crm", id));
                    if (reciboId) await deleteDoc(doc(db, "recibos", reciboId));
                    await ajustarStock(productId, -1);
                    alert("✅ Proceso completado. Dinero descontado de balances y stock físico restaurado.");
                } catch (e) { alert("Error al procesar la devolución."); }
            }
        }

        const qCrm = query(collection(db, "ventas-crm"), orderBy("date", "desc"));
        onSnapshot(qCrm, (snapshot) => {
            const tbody = document.getElementById('crm-tbody'); tbody.innerHTML = "";
            let cashTotal = 0, bankTotal = 0, totalSales = 0;
            
            snapshot.forEach(docSnap => {
                const sale = docSnap.data(), saleId = docSnap.id, val = sale.finalPriceCharged || 0, pId = sale.productId || 'undefined';
                totalSales += val;
                if(sale.paymentMethod === 'efectivo') cashTotal += val;
                if(sale.paymentMethod === 'banco') bankTotal += val;
                const dateObj = sale.date?.toDate ? sale.date.toDate() : new Date(sale.date);
                const dateStr = dateObj.toLocaleDateString('es-CO');

                tbody.innerHTML += `
                    <tr class="hover:bg-slate-750">
                        <td class="p-3 text-slate-400">${dateStr}<br><span class="text-[9px] font-mono text-slate-500">${esc(sale.numero||'')}</span></td>
                        <td class="p-3 font-bold text-white">${esc(sale.clientName)} <br><span class="text-[10px] text-slate-500 font-normal">CC: ${esc(sale.cc)}</span></td>
                        <td class="p-3 text-indigo-300">${esc(sale.phone)} <br><span class="text-[10px] text-slate-500">${esc(sale.email)}</span></td>
                        <td class="p-3">${esc(sale.product)}</td>
                        <td class="p-3 text-right font-bold text-emerald-400">$ ${formatNumberToCOP(val)}<br><span class="text-[9px] uppercase text-slate-500">${sale.paymentMethod}</span></td>
                        <td class="p-3 text-center flex gap-2 justify-center">
                            <button onclick="window.enviarRemision('${esc(sale.phone)}','${(sale.clientName||'').replace(/'/g,"")}','${(sale.product||'').replace(/'/g,"")}',${val},'${dateStr}','${sale.reciboId||''}')" class="bg-emerald-950/50 text-emerald-400 hover:bg-emerald-900 hover:text-white px-2 py-1.5 rounded text-[10px] font-bold border border-emerald-900/50 transition-colors">📤 Remisión</button>
                            <button onclick="window.returnSale('${saleId}', '${pId}', '${(sale.product||'').replace(/'/g,"")}', ${val}, '${sale.reciboId||''}')" class="bg-amber-950/50 text-amber-400 hover:bg-amber-900 hover:text-white px-2 py-1.5 rounded text-[10px] font-bold border border-amber-900/50 transition-colors">🔄 Devolución</button>
                            <button onclick="window.deleteSale('${saleId}', '${pId}', '${sale.reciboId||''}')" class="bg-red-950/50 text-red-400 hover:bg-red-900 hover:text-white px-2 py-1.5 rounded text-[10px] font-bold border border-red-900/50 transition-colors">🗑️ Error</button>
                        </td>
                    </tr>
                `;
            });
            window.dashboardCash = cashTotal; window.dashboardBank = bankTotal; window.dashboardSales = totalSales; recalculateFinancials();
        });

        function recalculateFinancials() {
            // Inversión = costo × cantidad de TODO lo ingresado (incluye archivados); los productos sin costo no suman.
            let totalInvestment = 0, pend = 0;
            allProducts.forEach(p => { if (p.costoPendiente) { if (!p.archivado) pend++; return; } totalInvestment += ((p.cost || 0) * p.qty); });
            document.getElementById('dash-pending').textContent = pend ? `⚠ ${pend} producto(s) sin costo, no incluidos` : '';
            const cash = window.dashboardCash || 0, bank = window.dashboardBank || 0, sales = window.dashboardSales || 0, balanceNeto = sales - totalInvestment;
            document.getElementById('dash-cash').innerText = `$ ${formatNumberToCOP(cash)}`;
            document.getElementById('dash-bank').innerText = `$ ${formatNumberToCOP(bank)}`;
            document.getElementById('dash-investment').innerText = `$ ${formatNumberToCOP(totalInvestment)}`;
            document.getElementById('dash-sales').innerText = `$ ${formatNumberToCOP(sales)}`;
            const balElement = document.getElementById('dash-balance'); balElement.innerText = `$ ${formatNumberToCOP(balanceNeto)}`;
            if (balanceNeto < 0) { balElement.classList.replace('text-emerald-400', 'text-red-400'); balElement.parentElement.classList.replace('border-emerald-700/50', 'border-red-900/50'); }
            else { balElement.classList.replace('text-red-400', 'text-emerald-400'); balElement.parentElement.classList.replace('border-red-900/50', 'border-emerald-700/50'); }
        }

        document.getElementById('btn-confirm-sale').addEventListener('click', async () => {
            const name = document.getElementById('client-name').value.trim(), phone = document.getElementById('client-phone').value.trim(), email = document.getElementById('client-email').value.trim(), cc = document.getElementById('client-id').value.trim() || 'N/A';
            const pm = document.getElementById('sale-payment-method').value, fp = document.getElementById('sale-price').value;
            const valor = parseInt((fp || '').replace(/\./g, ''));
            if(!name || !phone || !(valor > 0)) { alert("⚠️ Faltan datos del cliente obligatorios."); return; }
            if(phone.replace(/\D/g, '').length < 10) { alert("⚠️ El celular debe tener al menos 10 dígitos."); return; }
            if(email && !/^\S+@\S+\.\S+$/.test(email)) { alert("⚠️ El correo no parece válido."); return; }

            const btn = document.getElementById('btn-confirm-sale'); btn.innerText = "Procesando..."; btn.disabled = true;
            const fecha = new Date();
            const pRef = doc(db, 'inventario-pro', currentSaleId), cRef = doc(db, 'contadores', 'main'), sRef = doc(collection(db, 'ventas-crm')), rRef = doc(collection(db, 'recibos'));
            const saleLog = { productId: currentSaleId, clientName: name, phone, email, cc, product: currentSaleItem, costApplied: currentSaleCostRaw, suggestedPriceApplied: currentSaleSuggestedRaw, finalPriceCharged: valor, paymentMethod: pm, date: fecha, reciboId: rRef.id };
            const productoTxt = currentSaleItem;

            // 1. Venta + stock + n° de comprobante + recibo público: todo en UNA operación atómica
            try {
                await runTransaction(db, async (tx) => {
                    const ps = await tx.get(pRef), cs = await tx.get(cRef);
                    if (!ps.exists()) throw new Error('NO_PRODUCTO');
                    const pd = ps.data(), sold = pd.sold || 0;
                    if ((pd.qty || 0) - sold <= 0) throw new Error('SIN_STOCK');
                    const n = ((cs.exists() ? cs.data().comprobante : 0) || 0) + 1;
                    saleLog.numero = 'CS-' + pad(n, 4);
                    tx.set(cRef, { comprobante: n }, { merge: true });
                    tx.set(sRef, saleLog);
                    tx.set(rRef, { numero: saleLog.numero, fecha, cliente: name, cedula: enmascararCedula(cc), metodo: pm, producto: productoTxt, valor });
                    tx.update(pRef, { sold: sold + 1 });
                    if (!pd.archivado) tx.set(doc(db, 'catalogo', currentSaleId), catalogoDe({ ...pd, sold: sold + 1 }));
                });
            } catch (err) {
                console.error(err);
                alert(err.message === 'SIN_STOCK' ? '⛔ Este equipo ya no tiene unidades disponibles.' : 'No se pudo registrar la venta (no se guardó nada). Intenta de nuevo.');
                btn.innerText = "Confirmar Venta Real"; btn.disabled = false; return;
            }

            // 2. La venta ya está guardada: nada de lo siguiente puede deshacerla
            currentReciboUrl = `${location.origin}/recibo.html?r=${rRef.id}`; currentSalePhone = phone; currentSaleClient = name; currentSaleProduct = productoTxt;
            let pdfUrl = null;
            try { const pdf = await crearPDF({ numero: saleLog.numero, fecha, cliente: name, cedula: enmascararCedula(cc), metodo: pm, producto: productoTxt, valor }); pdfUrl = pdf.output('bloburl'); }
            catch (e) { console.error('PDF', e); }
            closeModal(); showSuccessModal(pdfUrl);
            btn.innerText = "Confirmar Venta Real"; btn.disabled = false;

            sendTelegramNotification(saleLog);
            // Correo automático en pausa hasta confirmar el correo oficial de CreaShop (poner EMAIL_AUTO = true para reactivarlo).
            const st = document.getElementById('mail-status');
            if (EMAIL_AUTO && email) { st.textContent = '✉️ Enviando correo…'; st.textContent = (await sendEmailReceipt(saleLog, currentReciboUrl)) ? `✉️ Correo enviado a ${email}` : '⚠️ No se pudo enviar el correo: envía el comprobante por WhatsApp.'; }
            else st.textContent = '';
        });

        document.getElementById('btn-wa-recibo').addEventListener('click', () => {
            let tel = (currentSalePhone || '').replace(/\D/g, ''); if (tel.length === 10) tel = '57' + tel;
            const msg = `Hola ${currentSaleClient} 👋 ¡Gracias por tu compra en Creashop! 🙌\n\n📦 ${currentSaleProduct}\n🧾 Tu comprobante de compra (PDF): ${currentReciboUrl}\n\n— Milo & Sarita, Creashop`;
            window.open(`https://wa.me/${tel}?text=${encodeURIComponent(msg)}`, '_blank');
        });
        document.getElementById('btn-copy-recibo').addEventListener('click', (e) => {
            navigator.clipboard.writeText(currentReciboUrl || '').then(() => { e.target.textContent = '✓ Link copiado'; setTimeout(() => e.target.textContent = '🔗 Copiar link del comprobante', 1800); });
        });

        const EMAIL_AUTO = false;
        async function sendEmailReceipt(data, reciboUrl) {
            const templateParams = {
                clientName: data.clientName, product: data.product, price: formatNumberToCOP(data.finalPriceCharged),
                paymentMethod: data.paymentMethod.toUpperCase(), email: data.email, numero: data.numero, recibo_url: reciboUrl
            };
            try { await emailjs.send(EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, templateParams, EMAILJS_PUBLIC_KEY); return true; }
            catch (error) { console.error("Fallo EmailJS:", error); return false; }
        }

        } // end initFirestoreListeners

        // El token de Telegram vive en el servidor (api/notify.js, variable de entorno en Vercel)
        async function sendTelegramNotification(data) {
            try {
                const idToken = await auth.currentUser.getIdToken();
                await fetch('/api/notify', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + idToken },
                    body: JSON.stringify({ product: data.product, finalPriceCharged: data.finalPriceCharged, paymentMethod: data.paymentMethod, clientName: data.clientName, phone: data.phone })
                });
            } catch (e) {}
        }
