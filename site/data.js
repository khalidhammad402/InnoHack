// Starting data for LiveQuote. Everything here can be edited in the app.
//
// Material prices: real public retail prices found on 28 Nov 2026, as listed by the shop
// (including 19% VAT). The pricing code removes the VAT before it uses them.
// Labour rates: starting values chosen by the team, not looked up. Each firm sets its own.

export const VAT_RATE = 0.19;

// The firm's own rules. Editable on the Policy page; these are the starting values.
export const POLICY = {
  wastePct: 10, // cutting waste added to panels and edge banding
  oilLitresPerM2: 0.16, // both faces, two coats, at 25 m² per litre per coat (Hornbach oil listing)
  materialMarkupPct: 0, // markup on material cost; 0 means materials are passed on at cost
  quoteValidDays: 30,
  paymentDays: 14,
};

export const MATERIALS = [
  { id: "M01", name: "Oak glued panel 27 mm", unit: "m²", grossPrice: 111.04, kind: "solid",
    supplier: "Hornbach (AT)", listing: "Leimholz Eiche Vintage 1200x600x27 mm, 79.95 EUR per piece",
    source: "https://www.hornbach.at/p/leimholz-eiche-vintage-durchgehende-lamellen-1200x600x27-mm/12058231/", date: "2026-11-28" },
  { id: "M02", name: "Beech glued panel 27 mm", unit: "m²", grossPrice: 55.87, kind: "solid",
    supplier: "Hornbach (AT)", listing: "Leimholzplatte Buche B/C keilgezinkt 2500x1210x27 mm, 169.00 EUR per piece",
    source: "https://www.hornbach.at/p/leimholzplatte-buche-b-c-keilgezinkt-2500x1210x27-mm/7476926/", date: "2026-11-28" },
  { id: "M03", name: "Birch plywood 18 mm", unit: "m²", grossPrice: 43.17, kind: "board",
    supplier: "Hornbach (DE)", listing: "Multiplex Birke BB/BB 2500x1250x18 mm, pallet of 5 for 674.50 EUR",
    source: "https://www.hornbach.de/shop/Moebelbau/Multiplexplatten/S24529/artikelliste.html", date: "2026-11-28" },
  { id: "M04", name: "White melamine chipboard 19 mm", unit: "m²", grossPrice: 19.13, kind: "board",
    supplier: "Bauhaus (AT)", listing: "Moebelbauplatte melamine-faced chipboard 260x25x1.9 cm, 9.95 EUR per piece",
    source: "https://www.bauhaus.at/regalboeden/moebelbauplatte/p/14052243", date: "2026-11-28" },
  { id: "M05", name: "Primed white MDF 19 mm, cut to size", unit: "m²", grossPrice: 42.2, kind: "board",
    supplier: "Bauhaus (DE)", listing: "MDF-Platte mit Grundierung nach Mass 19 mm, 42.20 EUR per m²",
    source: "https://www.bauhaus.info/zuschnittplatten/mdf-platte-mit-grundierung-nach-mass/p/14450979", date: "2026-11-28" },
  { id: "M06", name: "Thin HDF back panel 3 mm, white one side", unit: "m²", grossPrice: 9.38, kind: "back",
    supplier: "Hornbach (DE)", listing: "Fixmass Duenn-HDF einseitig weiss 1200x600x3 mm, 6.75 EUR per piece",
    source: "https://www.hornbach.de/p/fixmass-duenn-mdf-platte-einseitig-weiss-1200x600x3-mm/6617866/", date: "2026-11-28" },
  { id: "M07", name: "Steel square tube 40x40x2 mm", unit: "m", grossPrice: 9.24, kind: "metal",
    supplier: "metallshopper.de", listing: "Stahlrohr vierkant 40x40x2, from 9.24 EUR per metre",
    source: "https://metallshopper.de/Stahlrohr-vierkant-40x40x2", date: "2026-11-28" },
  { id: "M08", name: "Stainless steel square tube 40x40x2 mm", unit: "m", grossPrice: 25.12, kind: "metal",
    supplier: "metallshopper.de", listing: "Edelstahl Vierkantrohr ungeschliffen 40x40x2, from 25.12 EUR per metre",
    source: "https://metallshopper.de/Edelstahl-Vierkantrohr-ungeschliffen-40x40x2", date: "2026-11-28" },
  { id: "M09", name: "Edge banding, white, 19 mm", unit: "m", grossPrice: 1.18, kind: "edge",
    supplier: "Bauhaus (DE)", listing: "Kantoflex Umleimer Canyon White 5 m x 19 mm, 5.90 EUR per roll",
    source: "https://www.bauhaus.info/kanten-umleimer/kantoflex-umleimer/p/27177860", date: "2026-11-28" },
  { id: "M10", name: "Wood screw 4x40 mm", unit: "pcs", grossPrice: 0.05475, kind: "hardware",
    supplier: "Hornbach (DE)", listing: "HECO-TOPIX-plus 4x40 mm, 200 pieces for 10.95 EUR",
    source: "https://www.hornbach.de/p/heco-topix-plus-holzschraube-senkkopf-mit-fraestaschen-tx-teilgewinde-4x40-mm-schwarz-verzinkt-200-stueck/12167523/", date: "2026-11-28" },
  { id: "M11", name: "Shelf pin 5 mm, steel", unit: "pcs", grossPrice: 0.1995, kind: "hardware",
    supplier: "OBI (DE)", listing: "Hettich Loeffel-Bodentraeger 5 mm, 20 pieces for 3.99 EUR",
    source: "https://www.obi.de/p/8846669/hettich-loeffel-bodentraeger-5-mm-stahl-verzinkt-20-stueck", date: "2026-11-28" },
  { id: "M12", name: "Shelf bracket, steel, 380 mm, white", unit: "pcs", grossPrice: 2.625, kind: "hardware",
    supplier: "Hornbach (AT)", listing: "Winkeltraeger 1-reihig 380 mm weiss, 2 pieces for 5.25 EUR",
    source: "https://www.hornbach.at/p/winkeltraeger-1-reihig-380-mm-weiss-2-stueck/7023190/", date: "2026-11-28" },
  { id: "M13", name: "Hard wax oil, clear", unit: "l", grossPrice: 27.9333, kind: "finish",
    supplier: "Hornbach (AT)", listing: "Hartwachsoel farblos 750 ml, 20.95 EUR (covers 25 m² per litre, one coat)",
    source: "https://www.hornbach.at/p/hornbach-hartwachsoel-farblos-750-ml/10235361/", date: "2026-11-28" },
];

export const LABOUR = [
  { id: "L1", name: "Joinery", rate: 55 },
  { id: "L2", name: "Metalwork and welding", rate: 60 },
  { id: "L3", name: "Surface finishing", rate: 50 },
  { id: "L4", name: "Assembly", rate: 50 },
];
