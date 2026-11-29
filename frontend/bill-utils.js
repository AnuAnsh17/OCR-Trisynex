(function (root, factory) {
    const api = factory();
    if (typeof module === "object" && module.exports) module.exports = api;
    if (root) root.BillUtils = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
    const own = (object, key) => Object.prototype.hasOwnProperty.call(object || {}, key);
    const getEvidence = (items, path) => (items || []).filter(item => item?.field === path);
    const flattenFields = (value, prefix, evidence = []) => {
        const fields = [];
        const visit = (node, path) => {
            if (node === null || node === undefined || node === "") return;
            if (Array.isArray(node)) { node.forEach((item,index)=>visit(item,`${path}.${index}`)); return; }
            if (typeof node === "object") { Object.entries(node).forEach(([key,item])=>visit(item,`${path}.${key}`)); return; }
            fields.push({ path, value:node, evidence:getEvidence(evidence,path) });
        };
        visit(value,prefix); return fields;
    };
    const payable = money => {
        if (money?.payable_amount !== null && money?.payable_amount !== undefined) return { field: "money.payable_amount", value: money.payable_amount };
        if (money?.payable_by_due_date !== null && money?.payable_by_due_date !== undefined) return { field: "money.payable_by_due_date", value: money.payable_by_due_date };
        return null;
    };
    const formatCurrency = value => {
        const number = typeof value === "number" ? value : Number(String(value).replace(/[₹,\s]/g, ""));
        return Number.isFinite(number) ? new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(number) : String(value ?? "");
    };
    const formatDate = value => {
        if (typeof value !== "string") return value;
        const match = value.trim().match(/^(\d{1,2})[-/ ]([A-Za-z]{3}|\d{1,2})[-/ ](\d{2,4})$/);
        if (!match) return value;
        const months = { jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11 };
        const month = /^\d+$/.test(match[2]) ? Number(match[2])-1 : months[match[2].toLowerCase()];
        const year = Number(match[3].length === 2 ? `20${match[3]}` : match[3]);
        const date = new Date(year, month, Number(match[1]));
        return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("en-IN", { day:"2-digit", month:"short", year:"numeric" }).format(date);
    };
    const formatPhone = value => typeof value === "string" && /^[+\d][\d\s().-]{6,}$/.test(value.trim()) ? value.trim().replace(/(\d{5})(?=\d)/g, "$1 ").replace(/\s+/g, " ") : value;
    const formatUnit = (key, value) => {
        if (value === null || value === undefined) return "";
        if (/units|consumption|reading_difference|assessed_units|surplus_units|bought_units|sold_units/i.test(key)) return `${value} units`;
        if (/kw$|_kw|demand/i.test(key)) return `${value} kW`;
        if (/load/i.test(key)) return `${value} kW`;
        return value;
    };
    const formatField = (key, value) => {
        if (/amount|dues|arrears|rebate|payable|surcharge|security_deposit|charges|subsidy|gross|net_payable|rate/i.test(key) && (typeof value === "number" || /^-?\d[\d,.]*$/.test(String(value)))) return formatCurrency(value);
        if (/date|period_start|period_end/i.test(key)) return formatDate(value);
        if (/mobile|phone/i.test(key)) return formatPhone(String(value));
        return formatUnit(key, value);
    };
    function mapBBox(bbox, sourceWidth, sourceHeight, contentRect, frameRect) {
        if (!bbox || bbox.length < 4 || !sourceWidth || !sourceHeight || !contentRect?.width || !contentRect?.height) return null;
        const [x0,y0,x1,y1] = bbox.map(Number);
        const scaleX = contentRect.width / sourceWidth, scaleY = contentRect.height / sourceHeight;
        return { left: contentRect.left-frameRect.left+x0*scaleX, top: contentRect.top-frameRect.top+y0*scaleY, width: (x1-x0)*scaleX, height: (y1-y0)*scaleY };
    }
    return { own, getEvidence, flattenFields, payable, formatCurrency, formatDate, formatPhone, formatUnit, formatField, mapBBox };
});
