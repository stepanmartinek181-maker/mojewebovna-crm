// Nastavení CRM. Dokud je supabaseUrl prázdné, běží CRM ve zkušebním režimu
// a všechno si pamatuje jen prohlížeč, ve kterém je otevřené.
// Klíč „publishable“ je veřejný a smí tu být. Tajný klíč (service_role) sem NIKDY nedávej.
window.CRM_CONFIG = {
  supabaseUrl: 'https://vjedhuuhzkyoqwewyjle.supabase.co',
  supabaseKey: 'sb_publishable_P4jWd6BNmF50gZW0cXC6kQ_I9M8gSyj',
  // AI pomocník: zapni (true) až po nasazení funkce „pomocnik“ v Supabase a vložení klíče ke Claude API tam.
  aiPomocnik: false,
};
