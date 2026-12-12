// Generación del comprobante de compra (PDF). Compartido por el Manager y por recibo.html.
// Requiere jsPDF cargado (window.jspdf).

export const LOGO_URL = "https://res.cloudinary.com/kuiqhywf/image/upload/v1782980596/Untitled_design_eevo5x.jpg";

let _logo; // caché
export async function cargarLogo() {
    if (_logo !== undefined) return _logo;
    try {
        const blob = await (await fetch(LOGO_URL)).blob();
        _logo = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
    } catch (e) { _logo = null; }   // sin logo el PDF igual se genera
    return _logo;
}

const cop = (n) => new Intl.NumberFormat('es-CO').format(n || 0);

export function enmascararCedula(cc) {
    const d = String(cc || '').replace(/\D/g, '');
    return d.length > 4 ? '•••• ' + d.slice(-4) : (cc || 'N/A');
}

// d: { numero, fecha(Date), cliente, cedula, metodo, producto, valor }
export async function crearPDF(d) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('p', 'mm', 'a4');
    const logo = await cargarLogo();
    if (logo) { try { doc.addImage(logo, 'JPEG', 90, 10, 30, 30); } catch (e) {} }

    doc.setFont("helvetica", "bold"); doc.setFontSize(26); doc.setTextColor(15, 23, 42);
    doc.text("CREASHOP", 105, 46, null, null, "center");
    doc.setFontSize(9); doc.setFont("helvetica", "normal"); doc.setTextColor(100, 116, 139);
    doc.text("TIENDA AUDIOVISUAL • COMPROBANTE DE COMPRA", 105, 52, null, null, "center");
    doc.setDrawColor(226, 232, 240); doc.line(20, 58, 190, 58);

    doc.setFontSize(12); doc.setFont("helvetica", "bold"); doc.setTextColor(30, 41, 59);
    doc.text("DATOS DEL COMPROBANTE", 20, 68);
    doc.text(d.numero || '', 190, 68, null, null, "right");

    doc.setFontSize(10); doc.setFont("helvetica", "normal"); doc.setTextColor(71, 85, 105);
    const f = d.fecha instanceof Date ? d.fecha : new Date(d.fecha);
    doc.text(`Fecha de emisión: ${f.toLocaleDateString('es-CO')} ${f.toLocaleTimeString('es-CO')}`, 20, 76);
    doc.text(`Cliente: ${d.cliente}`, 20, 83);
    doc.text(`Identificación: ${d.cedula}`, 20, 90);
    doc.text(`Método de pago: ${String(d.metodo || '').toUpperCase()}`, 20, 97);

    doc.setFillColor(30, 41, 59); doc.rect(20, 108, 170, 8, 'F');
    doc.setFont("helvetica", "bold"); doc.setTextColor(255, 255, 255);
    doc.text("Descripción del equipo", 24, 113); doc.text("Total pagado", 186, 113, null, null, "right");

    doc.setFont("helvetica", "normal"); doc.setTextColor(51, 65, 85);
    const lineas = doc.splitTextToSize(d.producto || '', 110);
    doc.text(lineas, 24, 124);
    doc.setFont("helvetica", "bold");
    doc.text(`$ ${cop(d.valor)} COP`, 186, 124, null, null, "right");

    const y = 124 + Math.max(lineas.length, 1) * 5 + 8;
    doc.setDrawColor(203, 213, 225); doc.line(20, y, 190, y);
    doc.setFontSize(9); doc.setFont("helvetica", "italic"); doc.setTextColor(148, 163, 184);
    doc.text("Soporte de compra y garantía original.", 105, y + 12, null, null, "center");
    doc.text("WhatsApp 305 393 4048 · @creashop.co", 105, y + 18, null, null, "center");
    return doc;
}
