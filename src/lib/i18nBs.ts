import type { TicketNoteAuthorRole, UserRole } from '../types/iprijava';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatDateBs(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}.`;
}

export function formatTimeBs(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function formatDateTimeBs(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${formatDateBs(iso)} ${formatTimeBs(iso)}`;
}

const DEPARTMENT_LABELS_BS: Record<string, string> = {
  Recepcija: 'Recepcija',
  Reception: 'Recepcija',
  IT: 'IT podrška',
  Maintenance: 'Održavanje',
  Laundry: 'Praonica rublja',
  'Room Service': 'Posluga u sobu',
  General: 'Opće',
};

export function displayDepartmentNameBs(name: string): string {
  return DEPARTMENT_LABELS_BS[name] ?? name;
}

const ROLE_LABELS_BS: Record<string, string> = {
  superadmin: 'Superadministrator',
  admin: 'Administrator',
  supervisor: 'Supervizor',
  worker: 'Radnik',
  reception: 'Recepcija (Samo pregled · Pult za goste)',
  system: 'Sistem',
  system_or_ai_webhook: 'Gost',
  guest: 'Gost',
  gost: 'Gost',
};

export function displayRoleBs(
  role: UserRole | 'system' | string | null | undefined
): string {
  if (!role) return 'Sistem';
  const normalized = String(role).trim().toLowerCase();
  if (!normalized) return 'Sistem';
  return ROLE_LABELS_BS[normalized] ?? String(role);
}

const NOTE_AUTHOR_ROLE_LABELS_BS: Record<TicketNoteAuthorRole, string> = {
  guest: 'Gost',
  worker: 'Radnik',
  supervisor: 'Supervizor',
  admin: 'Administrator',
  superadmin: 'Superadmin',
  system: 'Sistem',
};

const NOTE_AUTHOR_ROLE_LABELS_EN: Record<TicketNoteAuthorRole, string> = {
  guest: 'Guest',
  worker: 'Worker',
  supervisor: 'Supervisor',
  admin: 'Admin',
  superadmin: 'Superadmin',
  system: 'System',
};

export function displayTicketNoteAuthorRole(
  role: TicketNoteAuthorRole | string | null | undefined,
  locale: 'bs' | 'en' = 'bs'
): string {
  const key = (role ?? 'system').toLowerCase() as TicketNoteAuthorRole;
  const dict = locale === 'en' ? NOTE_AUTHOR_ROLE_LABELS_EN : NOTE_AUTHOR_ROLE_LABELS_BS;
  return dict[key] ?? String(role ?? (locale === 'en' ? 'System' : 'Sistem'));
}

const ACCOUNT_STATUS_LABELS_BS: Record<'active' | 'deactivated' | 'deleted', string> = {
  active: 'Aktivan',
  deactivated: 'Deaktiviran',
  deleted: 'Obrisan',
};

export function displayAccountStatusBs(
  status: 'active' | 'deactivated' | 'deleted' | null | undefined
): string {
  if (!status) return 'Aktivan';
  return ACCOUNT_STATUS_LABELS_BS[status] ?? status;
}

const ENTITY_TYPE_LABELS_BS: Record<string, string> = {
  ticket: 'Radni nalog',
  user: 'Osoblje',
  hotel: 'Hotel',
  department: 'Odjel',
  department_catalog: 'Katalog odjela',
  hotel_rag_knowledge: 'Baza znanja',
  hotel_statutory_documents: 'Zakonski dokumenti',
  hotel_statutory_document: 'Zakonski dokumenti',
  room_service_menu: 'Jelovnik',
  room: 'Soba',
};

export function displayEntityTypeBs(entityType: string): string {
  return ENTITY_TYPE_LABELS_BS[entityType] ?? entityType;
}

const ACTION_LABELS_BS: Record<string, string> = {
  'hotel.created': 'Hotel kreiran',
  'hotel.updated': 'Hotel ažuriran',
  'hotel.deleted': 'Hotel obrisan',
  'department.created': 'Odjel kreiran',
  'department.enabled': 'Odjel aktiviran',
  'department.disabled': 'Odjel deaktiviran',
  'department.updated': 'Odjel ažuriran',
  'department.deleted': 'Odjel obrisan',
  'department_catalog.created': 'Globalni odjel dodan',
  'department_catalog.updated': 'Globalni odjel ažuriran',
  'department_catalog.deleted': 'Globalni odjel obrisan',
  'user.created': 'Korisnik kreiran',
  'user.updated': 'Korisnik ažuriran',
  'user.deactivated': 'Korisnik deaktiviran',
  'user.reactivated': 'Korisnik reaktiviran',
  'user.deleted': 'Korisnik obrisan',
  'hotel_admin.deactivated': 'Administrator hotela deaktiviran',
  'hotel_admin.reactivated': 'Administrator hotela reaktiviran',
  'hotel_admin.deleted': 'Administrator hotela obrisan',
  'ticket.created': 'Radni nalog kreiran',
  'ticket.updated': 'Radni nalog ažuriran',
  'ticket.deleted': 'Radni nalog obrisan',
  'ticket.assigned': 'Radnik dodijeljen',
  'ticket.unassigned': 'Dodjela radnika uklonjena',
  'ticket.status_updated': 'Status naloga ažuriran',
  'rag_knowledge.created': 'Članak baze znanja dodan',
  'rag_knowledge.updated': 'Članak baze znanja ažuriran',
  'rag_knowledge.deleted': 'Članak baze znanja obrisan',
  'statutory_document.created': 'Zakonski dokument dodan',
  'statutory_document.updated': 'Zakonski dokument ažuriran',
  'statutory_document.deleted': 'Sekcija zakonskog dokumenta obrisana',
  'statutory_document.batch_deleted': 'Uvoz zakonskog dokumenta obrisan',
  'room_service_menu.created': 'Stavka jelovnika dodana',
  'room_service_menu.updated': 'Stavka jelovnika ažurirana',
  'room_service_menu.deleted': 'Stavka jelovnika obrisana',
  'room.created': 'Soba dodana',
  'room.updated': 'Soba ažurirana',
  'room.deleted': 'Soba obrisana',
  'room.enabled': 'Soba aktivirana',
  'room.disabled': 'Soba deaktivirana',
};

export function displayActionBs(action: string): string {
  return ACTION_LABELS_BS[action] ?? action;
}

export const STANDARD_GUEST_LANGUAGES_BS = [
  'Bosanski',
  'Hrvatski',
  'Srpski',
  'Engleski',
  'Njemački',
  'Turski',
  'Arapski',
  'Francuski',
  'Talijanski',
  'Španski',
  'Ruski',
  'Poljski',
  'Češki',
  'Slovački',
  'Mađarski',
  'Slovenski',
  'Grčki',
  'Holandski',
  'Švedski',
  'Norveški',
  'Danski',
  'Ukrajinski',
  'Rumunski',
  'Bugarski',
  'Albanski',
  'Kineski',
  'Japanski',
  'Korejski',
  'Ostalo',
] as const;

export type StandardGuestLanguageBs = (typeof STANDARD_GUEST_LANGUAGES_BS)[number];

const GUEST_LANGUAGE_ALIASES: Record<string, StandardGuestLanguageBs> = {
  // Canonical Bosnian labels
  bosanski: 'Bosanski',
  hrvatski: 'Hrvatski',
  srpski: 'Srpski',
  engleski: 'Engleski',
  'njemački': 'Njemački',
  njemacki: 'Njemački',
  turski: 'Turski',
  arapski: 'Arapski',
  francuski: 'Francuski',
  talijanski: 'Talijanski',
  italijanski: 'Talijanski',
  'španski': 'Španski',
  spanski: 'Španski',
  ruski: 'Ruski',
  poljski: 'Poljski',
  'češki': 'Češki',
  ceski: 'Češki',
  'slovački': 'Slovački',
  slovacki: 'Slovački',
  'mađarski': 'Mađarski',
  madjarski: 'Mađarski',
  slovenski: 'Slovenski',
  'slovenački': 'Slovenski',
  slovenacki: 'Slovenski',
  'grčki': 'Grčki',
  grcki: 'Grčki',
  holandski: 'Holandski',
  nizozemski: 'Holandski',
  'švedski': 'Švedski',
  svedski: 'Švedski',
  'norveški': 'Norveški',
  norveski: 'Norveški',
  danski: 'Danski',
  ukrajinski: 'Ukrajinski',
  rumunski: 'Rumunski',
  bugarski: 'Bugarski',
  albanski: 'Albanski',
  kineski: 'Kineski',
  japanski: 'Japanski',
  korejski: 'Korejski',
  ostalo: 'Ostalo',

  // English names & common n8n outputs
  bosnian: 'Bosanski',
  croatian: 'Hrvatski',
  serbian: 'Srpski',
  english: 'Engleski',
  german: 'Njemački',
  turkish: 'Turski',
  arabic: 'Arapski',
  french: 'Francuski',
  italian: 'Talijanski',
  spanish: 'Španski',
  russian: 'Ruski',
  polish: 'Poljski',
  czech: 'Češki',
  slovak: 'Slovački',
  hungarian: 'Mađarski',
  slovenian: 'Slovenski',
  slovene: 'Slovenski',
  greek: 'Grčki',
  dutch: 'Holandski',
  swedish: 'Švedski',
  norwegian: 'Norveški',
  danish: 'Danski',
  ukrainian: 'Ukrajinski',
  romanian: 'Rumunski',
  bulgarian: 'Bugarski',
  albanian: 'Albanski',
  chinese: 'Kineski',
  mandarin: 'Kineski',
  japanese: 'Japanski',
  korean: 'Korejski',
  other: 'Ostalo',
  unknown: 'Ostalo',

  // Native names & variants
  deutsch: 'Njemački',
  'türkçe': 'Turski',
  turkce: 'Turski',
  'français': 'Francuski',
  francais: 'Francuski',
  italiano: 'Talijanski',
  'español': 'Španski',
  espanol: 'Španski',
  'русский': 'Ruski',
  polski: 'Poljski',
  'čeština': 'Češki',
  cestina: 'Češki',
  'slovenčina': 'Slovački',
  slovencina: 'Slovački',
  magyar: 'Mađarski',
  'slovenščina': 'Slovenski',
  nederlands: 'Holandski',
  svenska: 'Švedski',
  norsk: 'Norveški',
  dansk: 'Danski',
  'українська': 'Ukrajinski',
  'română': 'Rumunski',
  romana: 'Rumunski',
  'български': 'Bugarski',
  shqip: 'Albanski',
  'العربية': 'Arapski',
  'ελληνικά': 'Grčki',
  '中文': 'Kineski',
  '日本語': 'Japanski',
  '한국어': 'Korejski',

  // ISO 639-1 / locale codes
  bs: 'Bosanski',
  'bs-ba': 'Bosanski',
  hr: 'Hrvatski',
  'hr-hr': 'Hrvatski',
  sr: 'Srpski',
  'sr-rs': 'Srpski',
  en: 'Engleski',
  'en-us': 'Engleski',
  'en-gb': 'Engleski',
  de: 'Njemački',
  'de-de': 'Njemački',
  'de-at': 'Njemački',
  'de-ch': 'Njemački',
  tr: 'Turski',
  'tr-tr': 'Turski',
  ar: 'Arapski',
  fr: 'Francuski',
  'fr-fr': 'Francuski',
  it: 'Talijanski',
  'it-it': 'Talijanski',
  es: 'Španski',
  'es-es': 'Španski',
  ru: 'Ruski',
  pl: 'Poljski',
  cs: 'Češki',
  cz: 'Češki',
  sk: 'Slovački',
  hu: 'Mađarski',
  sl: 'Slovenski',
  el: 'Grčki',
  nl: 'Holandski',
  sv: 'Švedski',
  no: 'Norveški',
  nb: 'Norveški',
  nn: 'Norveški',
  da: 'Danski',
  uk: 'Ukrajinski',
  ro: 'Rumunski',
  bg: 'Bugarski',
  sq: 'Albanski',
  zh: 'Kineski',
  'zh-cn': 'Kineski',
  'zh-tw': 'Kineski',
  ja: 'Japanski',
  ko: 'Korejski',
};

export const GUEST_LANGUAGE_SEARCH_KEYWORDS: Record<StandardGuestLanguageBs, string> = {
  Bosanski: 'bosanski bosnian bs',
  Hrvatski: 'hrvatski croatian hr',
  Srpski: 'srpski serbian sr',
  Engleski: 'engleski english en',
  'Njemački': 'njemacki njemački german deutsch de',
  Turski: 'turski turkish turkce türkçe tr',
  Arapski: 'arapski arabic ar',
  Francuski: 'francuski french francais français fr',
  Talijanski: 'talijanski italijanski italian italiano it',
  'Španski': 'spanski španski spanish espanol español es',
  Ruski: 'ruski russian ru',
  Poljski: 'poljski polish polski pl',
  'Češki': 'ceski češki czech cestina čeština cs cz',
  'Slovački': 'slovacki slovački slovak slovencina slovenčina sk',
  'Mađarski': 'madjarski mađarski hungarian magyar hu',
  Slovenski: 'slovenski slovenacki slovenački slovenian slovene sl',
  'Grčki': 'grcki grčki greek el',
  Holandski: 'holandski nizozemski dutch nederlands nl',
  'Švedski': 'svedski švedski swedish svenska sv',
  'Norveški': 'norveski norveški norwegian norsk no nb nn',
  Danski: 'danski danish dansk da',
  Ukrajinski: 'ukrajinski ukrainian uk',
  Rumunski: 'rumunski romanian romana română ro',
  Bugarski: 'bugarski bulgarian bg',
  Albanski: 'albanski albanian shqip sq',
  Kineski: 'kineski chinese mandarin zh',
  Japanski: 'japanski japanese ja',
  Korejski: 'korejski korean ko',
  Ostalo: 'ostalo other',
};

export function isStandardGuestLanguageBs(lang: string | null | undefined): lang is StandardGuestLanguageBs {
  if (!lang) return false;
  return (STANDARD_GUEST_LANGUAGES_BS as readonly string[]).includes(lang);
}

export function resolveGuestLanguageOption(lang: string | null | undefined): string {
  const trimmed = (lang ?? '').trim();
  if (!trimmed) return 'Bosanski';
  const mapped = GUEST_LANGUAGE_ALIASES[trimmed.toLowerCase()];
  return mapped ?? trimmed;
}

export function displayGuestLanguageBs(lang: string | null | undefined): string {
  const trimmed = (lang ?? '').trim();
  if (!trimmed) return 'Bosanski';
  return GUEST_LANGUAGE_ALIASES[trimmed.toLowerCase()] ?? trimmed;
}

export function translateErrorToBs(message: string | null | undefined): string {
  if (!message) return 'Došlo je do neočekivane greške.';
  const lower = message.toLowerCase();

  if (lower.includes('your profile has been deactivated')) {
    return 'Vaš profil je deaktiviran. Molimo vas da kontaktirate administratora hotela ili sistemsku podršku.';
  }
  if (lower.includes('this profile has been deleted')) {
    return message;
  }
  if (lower.includes('invalid login credentials') || lower.includes('invalid credentials')) {
    return 'Neispravna e-pošta ili lozinka.';
  }
  if (lower.includes('email not confirmed')) {
    return 'E-pošta još nije potvrđena. Potvrdite adresu ili kontaktirajte administratora.';
  }
  if (lower.includes('supabase url and anon key must be configured')) {
    return 'Supabase URL i Anon ključ moraju biti konfigurisani prije osvježavanja.';
  }
  if (lower.includes('supabase is not configured') || lower.includes('supabase client is not configured')) {
    return 'Supabase veza nije konfigurisana. Provjerite sistemske postavke.';
  }
  if (lower.includes('no matching staff profile')) {
    return 'Prijavljeni korisnik nema odgovarajući profil osoblja u tabeli korisnika.';
  }
  if (lower.includes('already exists in supabase authentication')) {
    return 'Korisnik s ovom e-poštom već postoji u sistemu za autentifikaciju. Koristite drugu adresu e-pošte ili uklonite postojeći nalog.';
  }
  if (lower.includes('a staff account with email') && lower.includes('already exists')) {
    return 'Korisnički nalog osoblja s ovom adresom e-pošte već postoji.';
  }
  if (
    (lower.includes('phone number') || lower.includes('users_phone')) &&
    lower.includes('already exists')
  ) {
    return 'Korisnički nalog s ovim brojem telefona već postoji.';
  }
  if (lower.includes('phone number must be in international format')) {
    return 'Broj telefona mora biti u međunarodnom formatu sa + i pozivnim brojem države (npr. +387 61 000 000).';
  }
  if (lower.includes('server-side user creation is not configured')) {
    return 'Serversko kreiranje korisnika nije konfigurisano (potreban je SUPABASE_SERVICE_ROLE_KEY na serveru ili create-user Edge funkcija).';
  }
  if (lower.includes('your session has expired')) {
    return 'Vaša sesija je istekla. Molimo prijavite se ponovo.';
  }
  if (lower.includes('edit-user supabase edge function is not deployed')) {
    return 'Edge funkcija edit-user nije postavljena ili nije dostupna na serveru.';
  }
  if (lower.includes('delete-user supabase edge function is not deployed')) {
    return 'Edge funkcija delete-user nije postavljena ili nije dostupna na serveru.';
  }
  if (lower.includes('you cannot delete your own account')) {
    return 'Ne možete trajno obrisati vlastiti korisnički nalog.';
  }
  if (lower.includes('insufficient permissions to delete this user')) {
    return 'Nemate dozvolu za brisanje ovog korisničkog naloga.';
  }
  if (lower.includes('superadmin accounts cannot be deleted')) {
    return 'Superadmin nalozi se ne mogu obrisati.';
  }
  if (lower.includes('target user not found')) {
    return 'Ciljani korisnički nalog nije pronađen.';
  }
  if (lower.includes('deleted user accounts cannot be edited')) {
    return 'Obrisani korisnički nalozi se ne mogu uređivati.';
  }
  if (lower.includes('auth update failed')) {
    return 'Ažuriranje autentifikacijskog naloga nije uspjelo.';
  }
  if (lower.includes('database update failed')) {
    return 'Ažuriranje korisničkog profila u bazi nije uspjelo.';
  }
  if (lower.includes('database error saving new user')) {
    return 'Greška baze podataka pri čuvanju novog korisnika. Provjerite konfiguraciju baze i pokušajte ponovo.';
  }
  if (lower.includes('rate limit')) {
    return 'Prekoračeno je ograničenje broja poslanih poruka e-pošte. Sačekajte ili kontaktirajte administratora.';
  }
  if (lower.includes('users_id_fkey')) {
    return 'Nije moguće kreirati profil jer nedostaje potvrđen zapis za autentifikaciju za ovog korisnika.';
  }
  if (lower.includes('unable to reach authentication service')) {
    return 'Nije moguće uspostaviti vezu sa servisom za prijavu. Pokušajte ponovo.';
  }
  if (lower.includes('failed to load supabase data')) {
    return 'Učitavanje podataka iz baze nije uspjelo.';
  }
  if (lower.includes('failed to create staff user record') || lower.includes('unexpected error creating staff user')) {
    return 'Kreiranje zapisa osoblja nije uspjelo.';
  }
  if (lower.includes('failed to provision authentication account')) {
    return 'Kreiranje naloga za autentifikaciju nije uspjelo.';
  }
  if (lower.includes('failed to create hotel')) {
    return 'Kreiranje hotela nije uspjelo.';
  }
  if (lower.includes('failed to create department')) {
    return 'Kreiranje odjela nije uspjelo.';
  }
  if (lower.includes('failed to create ticket')) {
    return 'Kreiranje radnog naloga nije uspjelo.';
  }
  if (lower.includes('failed to create knowledge entry')) {
    return 'Kreiranje članka u bazi znanja nije uspjelo.';
  }
  if (lower.includes('failed to create menu item')) {
    return 'Kreiranje stavke jelovnika nije uspjelo.';
  }
  if (lower.includes('user already registered')) {
    return 'Korisnik s ovom adresom e-pošte je već registrovan.';
  }
  if (lower.includes('password should be at least')) {
    return 'Lozinka mora sadržavati najmanje 6 znakova.';
  }
  if (
    lower.includes('different from the old password') ||
    lower.includes('different from your temporary password') ||
    lower.includes('same_password')
  ) {
    return 'Nova lozinka mora biti drugačija od privremene lozinke.';
  }
  if (lower.includes('must_change_password')) {
    return 'Ažuriranje statusa obavezne promjene lozinke u bazi nije uspjelo.';
  }
  if (lower.includes('row-level security')) {
    return 'Nemate ovlaštenje za ovu radnju (sigurnosna politika baze podataka).';
  }
  if (lower.includes('duplicate key')) {
    return 'Zapis s istim podacima već postoji.';
  }
  if (lower.includes('room limit reached') || lower.includes('active rooms allowed')) {
    return 'Dostignuto je ograničenje paketa soba. Deaktivirajte neku od aktivnih soba ili kontaktirajte superadministratora za povećanje limita.';
  }
  if (
    lower.includes('rag limit') ||
    lower.includes('max_rag_limit') ||
    lower.includes('knowledge limit')
  ) {
    return 'Dostigli ste limit baze znanja za vaš paket. Kontaktirajte Super Admina za nadogradnju paketa.';
  }
  if (lower.includes('active room slots remaining')) {
    return 'Odabrani raspon premašuje preostali broj aktivnih soba dozvoljen paketom hotela.';
  }
  if (lower.includes('already exists for this hotel')) {
    return 'Soba s ovim brojem već postoji u ovom hotelu.';
  }
  if (lower.includes('no rooms are configured for this hotel')) {
    return 'Ovaj hotel još nema konfigurisanih soba. Prvo dodajte sobe u sekciji „Sobe i QR linkovi“.';
  }
  if (lower.includes('does not exist for this hotel') || lower.includes('invalid room')) {
    return 'Odabrana soba ne postoji u listi soba ovog hotela. Odaberite važeću sobu iz liste.';
  }
  if (lower.includes('please select a valid room')) {
    return 'Odaberite važeći broj sobe iz liste soba hotela.';
  }
  if (lower.includes('room is inactive') || lower.includes('room is not active')) {
    return 'Odabrana soba trenutno nije aktivna. Odaberite aktivnu sobu ili je aktivirajte u sekciji „Sobe i QR linkovi“.';
  }
  if (lower.includes('foreign key') || lower.includes('23503')) {
    return 'Odabrana soba ili odjel nije validan u bazi podataka. Provjerite konfiguraciju hotela i pokušajte ponovo.';
  }
  if (lower.includes('check constraint') || lower.includes('23514')) {
    return 'Uneseni podaci ne zadovoljavaju pravila baze podataka. Provjerite broj sobe i ostala polja.';
  }
  if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('network error')) {
    return 'Greška mreže pri povezivanju sa bazom podataka. Pokušajte ponovo.';
  }
  if (lower.includes('failed to send a request to the edge function')) {
    return 'Povezivanje sa servisom za brisanje naloga nije uspjelo. Pokušajte ponovo.';
  }
  if (lower.includes('edge function returned a non-2xx status code')) {
    return 'Servis za brisanje naloga je vratio grešku. Provjerite ovlaštenja i pokušajte ponovo.';
  }
  if (
    lower.includes('42p01') ||
    lower.includes('relation "users" does not exist') ||
    lower.includes("relation 'users' does not exist")
  ) {
    return 'Greška u bazi podataka (42P01): funkcija delete_managed_user ne koristi puni naziv tabele (public.users / auth.users). Potrebno je pokrenuti ažuriranu SQL migraciju u Supabase SQL Editoru.';
  }
  if (
    lower.includes('failed to delete account') ||
    lower === 'deletion failed' ||
    lower.includes('user deletion was unsuccessful')
  ) {
    return 'Brisanje naloga nije uspjelo. Pokušajte ponovo.';
  }
  if (lower.includes('superadmin accounts cannot be deleted')) {
    return 'Nalozi superadministratora ne mogu biti obrisani.';
  }
  if (lower.includes('user account not found')) {
    return 'Korisnički nalog nije pronađen.';
  }
  if (lower.includes('supabaseurl is required') || lower.includes('missing supabaseurl')) {
    return 'Supabase URL nije konfigurisan za brisanje naloga. Provjerite konfiguraciju okruženja.';
  }
  if (
    lower.includes('email link is invalid or has expired') ||
    lower.includes('otp_expired') ||
    lower.includes('token has expired') ||
    lower.includes('flow_state_expired')
  ) {
    return 'Link za resetovanje lozinke nije važeći ili je istekao. Zatražite novi link.';
  }
  if (
    lower.includes('auth session missing') ||
    lower.includes('session_not_found')
  ) {
    return 'Sesija za oporavak lozinke nedostaje ili je istekla. Zatražite novi link.';
  }
  if (
    lower.includes('invalid flow state') ||
    lower.includes('both auth code and code verifier') ||
    lower.includes('code verifier should be non-empty')
  ) {
    return 'Link za resetovanje lozinke nije moguće potvrditi u ovom pregledniku ili je istekao. Otvorite link u istom pregledniku u kojem ste ga zatražili ili zatražite novi link.';
  }
  if (lower.includes('for security purposes, you can only request this after')) {
    return 'Iz sigurnosnih razloga možete zatražiti novi link tek nakon nekoliko trenutaka.';
  }
  if (
    lower.includes('unable to validate email address') ||
    lower.includes('invalid email')
  ) {
    return 'Unesite ispravnu adresu e-pošte.';
  }
  if (lower.includes('error sending recovery email')) {
    return 'Slanje e-pošte za resetovanje lozinke nije uspjelo na serveru. Provjerite SMTP postavke i šablon e-pošte u Supabase autentifikaciji ili pokušajte ponovo kasnije.';
  }

  return message;
}
