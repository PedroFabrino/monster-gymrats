/**
 * Verified Monster Energy UPC-A codes keyed by canonical Flavor id.
 * Source: https://www.upcitemdb.com/info-monster_energy-drinks (45 listings).
 * Each code passes the UPC-A check digit and carries Monster's 070847 prefix.
 * The single-can code comes first (it is shown as the primary barcode);
 * other sizes and multipacks follow as aliases of the same Flavor.
 * Flavors without a verified code are intentionally absent (no barcode match).
 * The page is treated as the source of truth; 773821416168 is a retailer pack code
 * listed there (valid check digit, non-Monster prefix) and is kept as an alias.
 */
export const MONSTER_FLAVOR_BARCODES: Readonly<Record<string, readonly string[]>> = {
  "ultra-zero": ["070847012474", "070847017707", "070847012481", "070847013242", "070847015543"],
  "ultra-fiesta": ["070847034629"],
  "ultra-rosa": ["070847034643"],
  "ultra-red": ["070847017554"],
  "ultra-black": ["070847020530"],
  "ultra-gold": ["070847037804"],
  "ultra-sunrise": ["070847020905"],
  "ultra-watermelon": ["070847037989"],
  "ultra-blue-original": ["070847016205"],
  original: [
    "070847811169",
    "070847811701",
    "070847811244",
    "070847811176",
    "070847810162",
    "070847811237",
    "070847024576",
    "070847815037",
  ],
  "lo-carb": ["070847811268", "070847811213", "070847811299", "070847024590"],
  "monster-import": ["070847819509"],
  "pipeline-punch": ["070847022909"],
  "rehab-tea-lemonade": ["070847003342"],
  "rehab-peach": ["070847021520"],
  "rehab-rojo-tea": ["070847006145"],
  "java-loca-moca": ["070847812715", "773821416168"],
  "java-mean-bean": ["070847831037"],
  "zero-sugar": ["070847000044"],
  "absolutely-zero": ["070847000037", "070847000051"],
  "juice-khaos": ["070847811749"],
  "rehab-pink-lemonade": ["070847015246"],
  "rehab-orangeade": ["070847010463"],
  "rehab-original": ["070847003229"],
  "java-coffee-energy": ["070847812517", "070847812609"],
  "java-lo-ball": ["070847813101"],
  "maxx-super-dry": ["070847814047"],
};
