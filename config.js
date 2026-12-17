// Nastavení CRM. Dokud je supabaseUrl prázdné, běží CRM ve zkušebním režimu
// a všechno si pamatuje jen prohlížeč, ve kterém je otevřené.
// Klíč „publishable“ je veřejný a smí tu být. Tajný klíč (service_role) sem NIKDY nedávej.
window.CRM_CONFIG = {
  supabaseUrl: '',
  supabaseKey: '',
  // AI pomocník: zapni (true) až po nasazení funkce „pomocnik“ v Supabase a vložení klíče ke Claude API tam.
  aiPomocnik: false,
};
