// NexOmes Team: the staff app at /team/. Talks to one endpoint, /team-api (netlify/lib/team.js).
// No framework and no build step: every screen is drawn with h() and text nodes, never innerHTML,
// so names, notes and addresses typed by people are always shown as text.
(() => {
  'use strict'

  const TZ = 'America/New_York'
  const store = {
    get(k) { try { return localStorage.getItem(k) } catch { return null } },
    set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch { /* private mode: stay signed in for this visit only */ } },
  }
  const S = { token: store.get('nxteam.token'), lang: store.get('nxteam.lang') || ((navigator.language || '').startsWith('es') ? 'es' : 'en'), me: null, notice: true, shift: null, jobs: [], tab: 'today', staff: null, tick: 0 }

  // ---------- words ----------
  const T = {
    en: {
      team: 'Team', signIn: 'Sign in', phone: 'Mobile number', pin: 'PIN', pinHint: '4 to 6 digits', signInHelp: 'Use the number and PIN your manager gave you.',
      setupTitle: 'Set up NexOmes Team', setupText: 'No one has been added yet. Sign in once with the website admin login to create the first manager.', adminUser: 'Website admin user ID', adminPass: 'Website admin password',
      yourName: 'Your name', newPin: 'Choose a PIN', pinAgain: 'PIN again', create: 'Create my login', pinMismatch: 'The two PINs do not match.',
      noticeTitle: 'Before you start', noticeText: 'This app records your location at three moments: when you clock in, when you clock out, and when you upload a photo. It does not follow you in between. Your hours and photos are kept by NexOmes for payroll and job records.', understand: 'I understand',
      today: 'Today', hours: 'Hours', manage: 'Manage', account: 'Account', overview: 'Dashboard',
      onClock: 'On the clock now', nobodyOn: 'Nobody is clocked in right now.', jobsToday: 'Jobs today', hoursWeek: 'Hours this week', payWeek: 'Payroll this week', payNote: 'hours × rate, before taxes', doneOf: '{a} of {b} done', noJobsToday: 'No jobs scheduled today.',
      byPerson: 'This week by person', noWeek: 'No hours yet this week.', needsLook: 'Needs a look', noFlags: 'Nothing needs attention.', fNoLoc: '{n} punch(es) without a location this week', fEdited: '{n} punch(es) corrected by a manager this week', fLong: '{name} has been clocked in for over 12 hours',
      recentPhotos: 'Latest photos', seeAll: 'See all', working: 'working', updated: 'Updated',
      hello: 'Hello', clockedOut: 'You are clocked out', clockedIn: 'Clocked in', since: 'since', clockIn: 'Clock in', clockOut: 'Clock out', noJob: 'No specific job', clockInTo: 'Clock in to', whichJob: 'What are you working on?',
      locating: 'Getting your location…', noLocTitle: 'Location is not available', noLocText: 'Turn on location for this site if you can. If not, tell us why so your manager knows.', reason: 'Reason', continue: 'Continue', cancel: 'Cancel',
      outNote: 'Anything your manager should know? (optional)', jobs: 'Jobs', standing: 'Always', upcoming: 'Coming up', earlier: 'Earlier', noJobs: 'No jobs assigned to you right now.',
      directions: 'Directions', notes: 'Notes', people: 'People', checklist: 'Checklist', photos: 'Photos', before: 'Before', after: 'After', issue: 'Issue', issues: 'Issues', addPhoto: 'Add photo', uploading: 'Uploading…', noPhotos: 'No photos yet.',
      markDone: 'Mark job done', reopen: 'Reopen job', back: 'Back', here: 'You are clocked in on this job', close: 'Close', deletePhoto: 'Delete photo',
      thisWeek: 'This week', lastWeek: 'Last week', total: 'Total', noHours: 'No hours in this week.', now: 'now', edited: 'edited', general: 'General',
      staff: 'People', timesheets: 'Timesheets', addPerson: 'Add person', editPerson: 'Edit person', name: 'Name', teamL: 'Team', role: 'Role', roleStaff: 'Staff', roleManager: 'Manager', rate: 'Hourly rate ($)', language: 'Language',
      pinNew: 'PIN', pinKeep: 'New PIN (leave blank to keep)', active: 'Can sign in', save: 'Save', inactive: 'off', locked: 'locked',
      addJob: 'Add job', editJob: 'Edit job', title: 'Job name', address: 'Address', kind: 'Type', starts: 'Starts', ends: 'Ends', status: 'Status', assign: 'Assign to', items: 'Checklist items', itemsHint: 'One per line. Add Spanish after a | if you want.', useTemplate: 'Use the turnover checklist', leaveEmpty: 'Leave Starts empty for a job that is always listed (for example the office).',
      from: 'From', to: 'To', show: 'Show', person: 'Person', hrs: 'Hours', pay: 'Pay', punches: 'Punches', in: 'In', out: 'Out', breakMin: 'Unpaid break (minutes)', map: 'map', noGps: 'no location', addPunch: 'Add a missed punch', editPunch: 'Edit punch', why: 'Reason for the change', exportCsv: 'Export CSV', noPunches: 'No punches in these dates.', job: 'Job',
      changePin: 'Change PIN', oldPin: 'Current PIN', signOut: 'Sign out', homeTip: 'Tip: use your browser\'s Share or menu button and choose Add to Home Screen to open this like an app.', saved: 'Saved', done: 'Done',
      k_cleaning: 'Cleaning', k_property: 'Property', k_office: 'Office', k_rehab: 'Rehab', s_scheduled: 'Scheduled', s_in_progress: 'In progress', s_done: 'Done', s_cancelled: 'Cancelled',
      e_bad_login: 'That number and PIN do not match.', e_locked: 'Too many wrong tries. Try again in {m} minutes, or ask a manager to reset your PIN.', e_weak_pin: 'Choose a PIN of 4 to 6 digits that is not a simple pattern like 1234 or 0000.', e_bad_admin: 'That website admin login is not right.', e_bad_person: 'Enter a name and a 10-digit mobile number.',
      e_setup_done: 'Setup is already finished. Sign in instead.', e_signed_out: 'You have been signed out.', e_forbidden: 'Only a manager can do that.', e_not_found: 'That is not available any more.', e_already_in: 'You are already clocked in.', e_not_in: 'You are not clocked in.', e_need_location: 'A location or a reason is needed.',
      e_bad_photo: 'That photo could not be read. Try taking it again.', e_phone_taken: 'Someone else already has that number.', e_keep_self: 'You cannot switch yourself off or remove your own manager role.', e_bad_job: 'Give the job a name.', e_bad_times: 'The end must be after the start.', e_need_reason: 'A reason is needed.', e_bad_rate: 'Enter an hourly rate between 0 and 1000.', e_bad_pin: 'That is not your current PIN.', e_job_closed: 'That job is cancelled.',
      e_not_configured: 'The app is not connected yet. Tell your manager.', e_offline: 'No connection. Check your signal and try again.', e_server_error: 'Something went wrong on our side. Try again.', e_bad_request: 'That did not work. Try again.',
    },
    es: {
      team: 'Equipo', signIn: 'Entrar', phone: 'Número de celular', pin: 'PIN', pinHint: '4 a 6 dígitos', signInHelp: 'Use el número y el PIN que le dio su gerente.',
      setupTitle: 'Configurar NexOmes Team', setupText: 'Aún no se ha agregado a nadie. Entre una vez con el acceso de administrador del sitio web para crear el primer gerente.', adminUser: 'Usuario administrador del sitio', adminPass: 'Contraseña de administrador del sitio',
      yourName: 'Su nombre', newPin: 'Elija un PIN', pinAgain: 'PIN otra vez', create: 'Crear mi acceso', pinMismatch: 'Los dos PIN no coinciden.',
      noticeTitle: 'Antes de empezar', noticeText: 'Esta aplicación registra su ubicación en tres momentos: cuando marca entrada, cuando marca salida y cuando sube una foto. No le sigue entre esos momentos. NexOmes guarda sus horas y fotos para la nómina y el registro de trabajos.', understand: 'Entiendo',
      today: 'Hoy', hours: 'Horas', manage: 'Gestión', account: 'Cuenta', overview: 'Panel',
      onClock: 'Trabajando ahora', nobodyOn: 'Nadie tiene la entrada marcada en este momento.', jobsToday: 'Trabajos de hoy', hoursWeek: 'Horas esta semana', payWeek: 'Nómina esta semana', payNote: 'horas × pago, antes de impuestos', doneOf: '{a} de {b} terminados', noJobsToday: 'No hay trabajos programados hoy.',
      byPerson: 'Esta semana por persona', noWeek: 'Aún no hay horas esta semana.', needsLook: 'Para revisar', noFlags: 'Nada que revisar.', fNoLoc: '{n} marca(s) sin ubicación esta semana', fEdited: '{n} marca(s) corregidas por un gerente esta semana', fLong: '{name} lleva más de 12 horas con la entrada marcada',
      recentPhotos: 'Últimas fotos', seeAll: 'Ver todo', working: 'trabajando', updated: 'Actualizado',
      hello: 'Hola', clockedOut: 'No ha marcado entrada', clockedIn: 'Entrada marcada', since: 'desde', clockIn: 'Marcar entrada', clockOut: 'Marcar salida', noJob: 'Ningún trabajo en particular', clockInTo: 'Marcar entrada en', whichJob: '¿En qué va a trabajar?',
      locating: 'Buscando su ubicación…', noLocTitle: 'La ubicación no está disponible', noLocText: 'Active la ubicación para este sitio si puede. Si no, díganos por qué para que su gerente lo sepa.', reason: 'Motivo', continue: 'Continuar', cancel: 'Cancelar',
      outNote: '¿Algo que su gerente deba saber? (opcional)', jobs: 'Trabajos', standing: 'Siempre', upcoming: 'Próximos', earlier: 'Anteriores', noJobs: 'No tiene trabajos asignados en este momento.',
      directions: 'Cómo llegar', notes: 'Notas', people: 'Personas', checklist: 'Lista de verificación', photos: 'Fotos', before: 'Antes', after: 'Después', issue: 'Problema', issues: 'Problemas', addPhoto: 'Agregar foto', uploading: 'Subiendo…', noPhotos: 'Aún no hay fotos.',
      markDone: 'Marcar trabajo terminado', reopen: 'Reabrir trabajo', back: 'Atrás', here: 'Tiene la entrada marcada en este trabajo', close: 'Cerrar', deletePhoto: 'Borrar foto',
      thisWeek: 'Esta semana', lastWeek: 'Semana pasada', total: 'Total', noHours: 'No hay horas en esta semana.', now: 'ahora', edited: 'editado', general: 'General',
      staff: 'Personas', timesheets: 'Horas del equipo', addPerson: 'Agregar persona', editPerson: 'Editar persona', name: 'Nombre', teamL: 'Equipo', role: 'Rol', roleStaff: 'Personal', roleManager: 'Gerente', rate: 'Pago por hora ($)', language: 'Idioma',
      pinNew: 'PIN', pinKeep: 'PIN nuevo (en blanco para no cambiar)', active: 'Puede entrar', save: 'Guardar', inactive: 'apagado', locked: 'bloqueado',
      addJob: 'Agregar trabajo', editJob: 'Editar trabajo', title: 'Nombre del trabajo', address: 'Dirección', kind: 'Tipo', starts: 'Empieza', ends: 'Termina', status: 'Estado', assign: 'Asignar a', items: 'Puntos de la lista', itemsHint: 'Uno por línea. Agregue el español después de un | si quiere.', useTemplate: 'Usar la lista de limpieza', leaveEmpty: 'Deje Empieza en blanco para un trabajo que siempre aparece (por ejemplo la oficina).',
      from: 'Desde', to: 'Hasta', show: 'Mostrar', person: 'Persona', hrs: 'Horas', pay: 'Pago', punches: 'Marcas', in: 'Entrada', out: 'Salida', breakMin: 'Descanso sin pago (minutos)', map: 'mapa', noGps: 'sin ubicación', addPunch: 'Agregar una marca olvidada', editPunch: 'Editar marca', why: 'Motivo del cambio', exportCsv: 'Exportar CSV', noPunches: 'No hay marcas en estas fechas.', job: 'Trabajo',
      changePin: 'Cambiar PIN', oldPin: 'PIN actual', signOut: 'Salir', homeTip: 'Consejo: use el botón Compartir o el menú de su navegador y elija Agregar a pantalla de inicio para abrir esto como una aplicación.', saved: 'Guardado', done: 'Listo',
      k_cleaning: 'Limpieza', k_property: 'Propiedades', k_office: 'Oficina', k_rehab: 'Remodelación', s_scheduled: 'Programado', s_in_progress: 'En curso', s_done: 'Terminado', s_cancelled: 'Cancelado',
      e_bad_login: 'Ese número y PIN no coinciden.', e_locked: 'Demasiados intentos. Intente de nuevo en {m} minutos o pida a un gerente que cambie su PIN.', e_weak_pin: 'Elija un PIN de 4 a 6 dígitos que no sea un patrón simple como 1234 o 0000.', e_bad_admin: 'Ese acceso de administrador no es correcto.', e_bad_person: 'Escriba un nombre y un celular de 10 dígitos.',
      e_setup_done: 'La configuración ya terminó. Entre con su PIN.', e_signed_out: 'Su sesión se cerró.', e_forbidden: 'Solo un gerente puede hacer eso.', e_not_found: 'Eso ya no está disponible.', e_already_in: 'Ya tiene la entrada marcada.', e_not_in: 'No tiene la entrada marcada.', e_need_location: 'Se necesita la ubicación o un motivo.',
      e_bad_photo: 'No se pudo leer la foto. Tómela otra vez.', e_phone_taken: 'Otra persona ya tiene ese número.', e_keep_self: 'No puede apagarse a sí mismo ni quitarse el rol de gerente.', e_bad_job: 'Póngale un nombre al trabajo.', e_bad_times: 'El final debe ser después del inicio.', e_need_reason: 'Se necesita un motivo.', e_bad_rate: 'Escriba un pago por hora entre 0 y 1000.', e_bad_pin: 'Ese no es su PIN actual.', e_job_closed: 'Ese trabajo está cancelado.',
      e_not_configured: 'La aplicación aún no está conectada. Avise a su gerente.', e_offline: 'Sin conexión. Revise su señal e intente de nuevo.', e_server_error: 'Algo salió mal de nuestro lado. Intente de nuevo.', e_bad_request: 'Eso no funcionó. Intente de nuevo.',
    },
  }
  const t = k => T[S.lang][k] || T.en[k] || k
  const errText = e => (t('e_' + (e && e.code)) === 'e_' + (e && e.code) ? t('e_bad_request') : t('e_' + e.code)).replace('{m}', (e && e.minutes) || 15)

  // The crew's own turnover checklist (English | Spanish), with the two photo steps that the photo report depends on
  const TURNOVER = [
    ['Take BEFORE photos of every room.', 'Tomar fotos de ANTES en cada habitación.'],
    ['Remove trash from kitchen and bathrooms; place new bags.', 'Retirar la basura de la cocina y los baños; colocar bolsas nuevas.'],
    ['Clean high-touch surfaces: countertops, tables, shelves, exterior of appliances, switches, door handles, and remote controls.', 'Limpiar superficies de alto contacto: encimeras, mesas, estantes, exterior de electrodomésticos, interruptores, manijas de puertas y controles remotos.'],
    ['Clean mirrors and glass surfaces; remove fingerprints from fixtures.', 'Limpiar espejos y superficies de vidrio; eliminar huellas de los accesorios.'],
    ['Kitchen: clean and degrease; clean exterior of appliances, stove, oven, and hood.', 'Cocina: limpiar y desengrasar; limpiar exterior de electrodomésticos, estufa, horno y extractor.'],
    ['Bathrooms: clean and disinfect toilets, sinks, showers, and bathtubs; clean mirrors and faucets; empty trash; replace towels as needed.', 'Baños: limpiar y desinfectar inodoros, lavamanos, duchas y bañeras; limpiar espejos y grifos; vaciar basura; reemplazar toallas según sea necesario.'],
    ['Bedrooms: change bedding; make beds carefully; dust surfaces; clean remote controls.', 'Dormitorios: cambiar ropa de cama; tender las camas con cuidado; quitar el polvo de las superficies; limpiar controles remotos.'],
    ['Common areas: dust electronics and surfaces; arrange furniture; clear surfaces.', 'Áreas comunes: quitar polvo de electrónicos y superficies; ordenar muebles; despejar superficies.'],
    ['Vacuum all floors and carpets; mop hard floors.', 'Aspirar todos los pisos y alfombras; trapear pisos duros.'],
    ['Wash used towels and sheets; replace with clean sets.', 'Lavar toallas y sábanas usadas; reemplazar por juegos limpios.'],
    ['Disinfect high-touch areas: faucet handles, cabinets, etc.', 'Desinfectar áreas de alto contacto: manijas de grifos, gabinetes, etc.'],
    ['Sweep, vacuum, and mop all rooms; pay attention to corners.', 'Barrer, aspirar y trapear todas las habitaciones; prestar atención a las esquinas.'],
    ['Clean baseboards and corners to remove dust.', 'Limpiar rodapiés y esquinas para eliminar el polvo.'],
    ['Ensure everything is in its place and free of trash.', 'Asegurarse de que todo esté en su lugar y sin basura.'],
    ['Final check: confirm that nothing has been overlooked and everything looks tidy.', 'Verificación final: confirmar que nada se haya pasado por alto y que todo luzca ordenado.'],
    ['Take AFTER photos of every room.', 'Tomar fotos de DESPUÉS en cada habitación.'],
  ]

  // ---------- drawing ----------
  function h(tag, props, ...kids) {
    const el = document.createElement(tag)
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue
      if (k === 'class') el.className = v
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
      else if (k === 'value') el.value = v
      else if (k === 'checked' || k === 'disabled' || k === 'selected') el[k] = Boolean(v)
      else el.setAttribute(k, v === true ? '' : v)
    }
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)))
    return el
  }
  const $app = document.getElementById('app'), $tabs = document.getElementById('tabs'), $toast = document.getElementById('toast')
  const show = (...kids) => { $app.replaceChildren(...kids.flat(Infinity).filter(k => k != null && k !== false)); window.scrollTo(0, 0) }
  // On a big screen: 'wide' screens use the whole page, the rest stay a comfortable reading width
  const wide = on => { $app.dataset.w = on ? 'wide' : '' }
  const bigScreen = () => window.matchMedia('(min-width: 1000px)').matches
  const signedIn = on => { document.body.classList.toggle('in', on); $tabs.hidden = !on }
  const put = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter(k => k != null && k !== false))
  const brand = () => h('div', { class: 'brand' }, h('b', null, 'Nex'), h('i', null, 'Omes'), h('small', null, t('team')))
  const field = (label, input) => h('label', { class: 'f' }, label, input)
  const sec = text => h('div', { class: 'sec' }, text)
  let toastTimer
  function toast(msg, bad) { $toast.textContent = msg; $toast.className = bad ? 'bad' : ''; $toast.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $toast.hidden = true }, bad ? 5200 : 2400) }
  const oops = e => toast(errText(e), true)

  function sheet(title, body, onClose) {
    closeSheet(); $toast.hidden = true
    const box = h('div', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('h2', null, title), h('div', { class: 'stack', style: 'margin-top:14px' }, body))
    const wrap = h('div', { id: 'sheet', onclick: e => { if (e.target === wrap) { closeSheet(); onClose && onClose() } } }, box)
    document.body.append(wrap)
    const first = box.querySelector('input,select,textarea,button'); first && first.focus({ preventScroll: true })
  }
  function closeSheet() { const s = document.getElementById('sheet'); s && s.remove() }
  // Run something from a button without letting a second tap send it twice
  async function busy(btn, fn) {
    if (btn.disabled) return
    btn.disabled = true
    try { await fn() } catch (e) { oops(e) } finally { btn.disabled = false }
  }

  // ---------- time and money ----------
  const loc = () => (S.lang === 'es' ? 'es-US' : 'en-US')
  const fmt = (iso, o) => new Intl.DateTimeFormat(loc(), { timeZone: TZ, ...o }).format(new Date(iso))
  const fTime = iso => fmt(iso, { hour: 'numeric', minute: '2-digit' })
  const fDay = iso => fmt(iso, { weekday: 'short', month: 'short', day: 'numeric' })
  const parts = iso => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' }).formatToParts(new Date(iso)).map(p => [p.type, p.value]))
  const dayKey = iso => { const p = parts(iso); return `${p.year}-${p.month}-${p.day}` }
  const localInput = iso => { if (!iso) return ''; const p = parts(iso); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}` }
  // Monday of the pay week holding today (Rochester time), plus n days, as YYYY-MM-DD
  function weekDay(n) {
    const p = parts(new Date().toISOString()), wd = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday)
    return new Date(Date.UTC(+p.year, +p.month - 1, +p.day - wd + n)).toISOString().slice(0, 10)
  }
  const fDur = min => `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m`
  const hrs = min => (min / 60).toFixed(2)
  const money = n => (n == null ? '' : '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
  const fPhone = p => (p && p.length === 10 ? `(${p.slice(0, 3)}) ${p.slice(3, 6)}-${p.slice(6)}` : p || '')
  const itemText = i => (S.lang === 'es' ? i.es || i.en : i.en || i.es)
  const statusChip = s => h('span', { class: 'chip ' + ({ in_progress: 'warn', done: 'ok', cancelled: 'bad' }[s] || '') }, t('s_' + s))
  const mapLink = (lat, lng) => `https://www.google.com/maps?q=${lat},${lng}`

  // ---------- server ----------
  async function api(action, data) {
    let res
    try {
      res = await fetch('/team-api', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(S.token ? { Authorization: 'Bearer ' + S.token } : {}) }, body: JSON.stringify({ action, ...(data || {}) }) })
    } catch { throw { code: 'offline' } }
    let body
    try { body = await res.json() } catch { body = { success: false, code: 'server_error' } }
    if (!body.success) {
      if (body.code === 'signed_out' && S.token) { signOut(true); }
      throw body
    }
    return body
  }
  function signOut(expired) {
    S.token = null; S.me = null; S.shift = null; S.jobs = []; S.staff = null
    store.set('nxteam.token', null); closeSheet(); clearInterval(S.tick); signedIn(false)
    viewLogin()
    if (expired) toast(t('e_signed_out'), true)
  }
  // setLang shows a language; chooseLang also remembers it on this phone. Until someone chooses,
  // the language their manager set for them is used as soon as they sign in.
  function setLang(l) { S.lang = l === 'es' ? 'es' : 'en'; document.documentElement.lang = S.lang }
  function chooseLang(l) { setLang(l); store.set('nxteam.lang', S.lang) }
  const langLink = again => h('button', { class: 'link', type: 'button', onclick: () => { chooseLang(S.lang === 'es' ? 'en' : 'es'); again() } }, S.lang === 'es' ? 'English' : 'Español')

  // Where the phone is right now, or null if it will not say
  function locate() {
    return new Promise(resolve => {
      if (!navigator.geolocation) return resolve(null)
      navigator.geolocation.getCurrentPosition(
        p => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }),
        () => resolve(null), { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 })
    })
  }
  // Location if we can get it; otherwise ask for a reason. Resolves to what to send, or null if they backed out.
  async function whereAmI() {
    toast(t('locating'))
    const at = await locate()
    $toast.hidden = true
    if (at) return at
    return new Promise(resolve => {
      const why = h('input', { type: 'text', maxlength: 300, autocomplete: 'off' })
      sheet(t('noLocTitle'), [
        h('p', { class: 'muted' }, t('noLocText')), field(t('reason'), why),
        h('button', { class: 'btn block', type: 'button', onclick: () => { if (!why.value.trim()) return why.focus(); closeSheet(); resolve({ noLoc: why.value.trim() }) } }, t('continue')),
        h('button', { class: 'btn ghost block', type: 'button', onclick: () => { closeSheet(); resolve(null) } }, t('cancel')),
      ], () => resolve(null))
    })
  }

  // ---------- signing in ----------
  const pinInput = (auto) => h('input', { type: 'password', inputmode: 'numeric', pattern: '[0-9]*', maxlength: 6, autocomplete: auto || 'current-password', placeholder: t('pinHint') })

  function viewLogin() {
    signedIn(false); wide(false)
    const phone = h('input', { type: 'tel', inputmode: 'tel', autocomplete: 'username', placeholder: '(585) 555-0100' }), pin = pinInput()
    const go = h('button', { class: 'btn block', type: 'submit' }, t('signIn'))
    show(h('div', { class: 'stack', style: 'padding-top:10vh' }, brand(), h('h1', { style: 'margin-top:26px' }, t('signIn')), h('p', { class: 'muted' }, t('signInHelp')),
      h('form', { class: 'stack', onsubmit: e => { e.preventDefault(); busy(go, async () => { const r = await api('login', { phone: phone.value, pin: pin.value }); entered(r) }) } }, field(t('phone'), phone), field(t('pin'), pin), go),
      h('p', { class: 'center' }, langLink(viewLogin))))
  }

  function viewSetup() {
    signedIn(false); wide(false)
    const user = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'none' }), pass = h('input', { type: 'password', autocomplete: 'off' })
    const name = h('input', { type: 'text', autocomplete: 'name' }), phone = h('input', { type: 'tel', inputmode: 'tel', autocomplete: 'tel' }), pin = pinInput('new-password'), pin2 = pinInput('new-password')
    const go = h('button', { class: 'btn block', type: 'submit' }, t('create'))
    show(h('div', { class: 'stack', style: 'padding-top:4vh' }, brand(), h('h1', { style: 'margin-top:22px' }, t('setupTitle')), h('p', { class: 'muted' }, t('setupText')),
      h('form', { class: 'stack', onsubmit: e => {
        e.preventDefault()
        if (pin.value !== pin2.value) return toast(t('pinMismatch'), true)
        busy(go, async () => entered(await api('setup', { adminUser: user.value, adminPass: pass.value, name: name.value, phone: phone.value, pin: pin.value, lang: S.lang })))
      } }, field(t('adminUser'), user), field(t('adminPass'), pass), field(t('yourName'), name), field(t('phone'), phone), field(t('newPin'), pin), field(t('pinAgain'), pin2), go),
      h('p', { class: 'center' }, langLink(viewSetup))))
  }

  function entered(r) {
    S.token = r.token; store.set('nxteam.token', r.token); S.me = r.me; S.notice = r.notice
    if (r.me.lang && !store.get('nxteam.lang')) setLang(r.me.lang)
    S.notice ? start() : viewNotice()
  }

  function viewNotice() {
    signedIn(false); wide(false)
    const go = h('button', { class: 'btn block', type: 'button', onclick: () => busy(go, async () => { await api('ack-notice'); S.notice = true; start() }) }, t('understand'))
    show(h('div', { class: 'stack', style: 'padding-top:8vh' }, brand(), h('h1', { style: 'margin-top:22px' }, t('noticeTitle')), h('p', null, t('noticeText')), go))
  }

  // ---------- the tab bar ----------
  const ICON = {
    today: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z', hours: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
    manage: 'M4 6h16M4 12h16M4 18h10', account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20a8 8 0 0 1 16 0',
    overview: 'M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z',
  }
  function drawTabs() {
    const names = S.me.role === 'manager' ? ['overview', 'today', 'hours', 'manage', 'account'] : ['today', 'hours', 'account']
    const svg = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); s.append(p); return s }
    $tabs.querySelector('div').replaceChildren(...names.map(n => h('button', { type: 'button', class: S.tab === n ? 'on' : '', 'aria-current': S.tab === n ? 'page' : null, onclick: () => go(n) }, svg(ICON[n]), t(n))))
    signedIn(true)
  }
  function go(tab) { S.tab = tab; closeSheet(); clearInterval(S.tick); drawTabs(); ({ overview: viewOverview, today: viewToday, hours: viewHours, manage: viewManage, account: viewAccount })[tab]() }
  // A manager at a desk lands on the dashboard; everyone else, and managers on a phone, land on Today
  function start() { setLang(S.lang); go(S.me.role === 'manager' && bigScreen() ? 'overview' : 'today') }

  // ---------- today ----------
  async function viewToday() {
    try { const r = await api('today'); S.jobs = r.jobs; S.shift = r.shift } catch (e) { if (e.code !== 'signed_out') oops(e); if (!S.me) return }
    if (S.tab !== 'today') return
    wide(true)
    const today = dayKey(new Date().toISOString())
    const standing = S.jobs.filter(j => !j.starts_at), dated = S.jobs.filter(j => j.starts_at)
    const groups = [[t('today'), dated.filter(j => dayKey(j.starts_at) === today)], [t('upcoming'), dated.filter(j => dayKey(j.starts_at) > today)], [t('standing'), standing], [t('earlier'), dated.filter(j => dayKey(j.starts_at) < today)]]
    show(h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'muted small' }, fmt(new Date().toISOString(), { weekday: 'long', month: 'long', day: 'numeric' })), h('h1', null, `${t('hello')}, ${S.me.name.split(' ')[0]}`))),
      h('div', { class: 'clockwrap', style: 'margin-top:16px' }, clockCard()),
      S.jobs.length ? groups.filter(g => g[1].length).map(g => [sec(g[0]), h('div', { class: 'grid cards' }, g[1].map(jobCard))]) : h('p', { class: 'muted gap' }, t('noJobs')))
    clearInterval(S.tick); S.tick = setInterval(tickClock, 1000); tickClock()
  }
  function tickClock() {
    const el = document.getElementById('timer')
    if (!el || !S.shift) return
    const s = Math.max(0, Math.floor((Date.now() - Date.parse(S.shift.clock_in_at)) / 1000))
    el.textContent = `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
  }
  function clockCard() {
    if (S.shift) {
      const job = S.jobs.find(j => j.id === S.shift.job_id)
      const out = h('button', { class: 'btn big block out', type: 'button', onclick: () => clockOut(out) }, t('clockOut'))
      return h('div', { class: 'clock stack' }, h('div', { class: 'muted small' }, `${t('clockedIn')} ${t('since')} ${fTime(S.shift.clock_in_at)}${job ? ' · ' + job.title : ''}`), h('div', { class: 't', id: 'timer' }, '0:00:00'), out)
    }
    const inn = h('button', { class: 'btn big block', type: 'button', onclick: () => pickJob(inn) }, t('clockIn'))
    return h('div', { class: 'clock stack' }, h('div', { class: 'muted small' }, t('clockedOut')), inn)
  }
  function jobCard(j) {
    return h('button', { class: 'card tap', type: 'button', onclick: () => viewJob(j.id) },
      h('div', { class: 'row' }, h('div', { class: 'grow' }, j.starts_at ? h('div', { class: 'muted small' }, `${fDay(j.starts_at)} · ${fTime(j.starts_at)}${j.ends_at ? ' – ' + fTime(j.ends_at) : ''}`) : null, h('h3', null, j.title)), statusChip(j.status)),
      j.address ? h('div', { class: 'muted small', style: 'margin-top:4px' }, j.address) : null,
      j.items ? h('div', { class: 'row', style: 'margin-top:10px' }, h('div', { class: 'bar grow' }, h('i', { style: `width:${Math.round(j.done / j.items * 100)}%` })), h('span', { class: 'muted small' }, `${j.done}/${j.items}`)) : null,
      S.me.role === 'manager' && j.staff.length ? h('div', { class: 'muted small', style: 'margin-top:8px' }, j.staff.map(s => s.name).join(', ')) : null)
  }
  // Clock in: straight in when there is nothing to choose, otherwise ask which job
  function pickJob(btn) {
    const open = S.jobs.filter(j => j.status === 'scheduled' || j.status === 'in_progress')
    if (!open.length) return clockIn(btn, null)
    sheet(t('whichJob'), [
      open.map(j => h('button', { class: 'card tap', type: 'button', onclick: e => clockIn(e.currentTarget, j.id) }, h('h3', null, j.title), j.address ? h('div', { class: 'muted small' }, j.address) : null)),
      h('button', { class: 'btn soft block', type: 'button', onclick: e => clockIn(e.currentTarget, null) }, t('noJob')),
      h('button', { class: 'btn ghost block', type: 'button', onclick: closeSheet }, t('cancel')),
    ])
  }
  function clockIn(btn, jobId, then) {
    busy(btn, async () => {
      closeSheet()
      const at = await whereAmI()
      if (!at) return
      const r = await api('clock-in', { jobId, ...at })
      S.shift = r.shift; toast(`${t('clockedIn')} · ${fTime(r.shift.clock_in_at)}`)
      then ? then() : viewToday()
    })
  }
  function clockOut(btn, then) {
    const note = h('textarea', { maxlength: 1000 })
    const yes = h('button', { class: 'btn block out', type: 'button', onclick: () => busy(yes, async () => {
      closeSheet()
      const at = await whereAmI()
      if (!at) return
      await api('clock-out', { ...at, note: note.value })
      S.shift = null; toast(t('done'))
      then ? then() : viewToday()
    }) }, t('clockOut'))
    sheet(t('clockOut'), [field(t('outNote'), note), yes, h('button', { class: 'btn ghost block', type: 'button', onclick: closeSheet }, t('cancel'))])
  }

  // ---------- one job ----------
  async function viewJob(id) {
    clearInterval(S.tick)
    let job
    try { job = (await api('job', { id })).job } catch (e) { return oops(e) }
    wide(false)
    const again = () => viewJob(id)
    const here = S.shift && S.shift.job_id === job.id
    const total = job.checklist.length, done = job.checklist.filter(i => i.done).length
    const prog = h('i', { style: `width:${total ? Math.round(done / total * 100) : 0}%` }), count = h('span', { class: 'muted small' }, `${done}/${total}`)
    const list = h('div', { class: 'card' }, job.checklist.map(i => {
      const who = h('div', { class: 'muted small' }, i.done && i.by ? `${i.by} · ${fTime(i.at)}` : '')
      const row = h('button', { class: 'check' + (i.done ? ' on' : ''), type: 'button', role: 'checkbox', 'aria-checked': String(i.done), onclick: async () => {
        i.done = !i.done; row.classList.toggle('on', i.done); row.setAttribute('aria-checked', String(i.done)); who.textContent = i.done ? `${S.me.name} · ${fTime(new Date().toISOString())}` : ''
        const n = job.checklist.filter(x => x.done).length; prog.style.width = Math.round(n / total * 100) + '%'; count.textContent = `${n}/${total}`
        try { await api('check', { jobId: job.id, itemId: i.id, done: i.done }) } catch (e) { oops(e); again() }
      } }, h('span', { class: 'box', 'aria-hidden': 'true' }, '✓'), h('span', { class: 'grow' }, h('div', { class: 'lab' }, itemText(i)), who))
      return row
    }))
    // Before, After and Issues each get their own box, so nobody has to read a small label to tell them apart
    const photoGroup = kind => {
      const mine = job.photos.filter(p => p.kind === kind)
      const count = h('span', { class: 'chip ' + PHOTO_TONE[kind] }, mine.length)
      const grid = h('div', { class: 'photos', 'data-photos': kind }, mine.map(p => photoTile(p, again)))
      const none = h('p', { class: 'muted small' }, t('noPhotos')); none.hidden = mine.length > 0
      const input = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, 'data-kind': kind, onchange: () => { const f = input.files[0]; input.value = ''; if (f) addPhoto(job.id, kind, f, grid, none, again, count) } })
      return h('div', { class: 'card pgroup ' + kind }, h('div', { class: 'row' }, h('h3', { class: 'grow' }, t(kind === 'issue' ? 'issues' : kind)), count, input, h('button', { class: 'btn soft sm', type: 'button', onclick: () => input.click() }, '+ ' + t('addPhoto'))),
        h('div', { style: 'margin-top:12px' }, none, grid))
    }
    const inBtn = h('button', { class: 'btn block', type: 'button', onclick: () => clockIn(inBtn, job.id, again) }, `${t('clockInTo')} ${job.title}`)
    const outBtn = h('button', { class: 'btn block out', type: 'button', onclick: () => clockOut(outBtn, again) }, t('clockOut'))
    const setStatus = status => e => busy(e.currentTarget, async () => { await api('job-status', { id: job.id, status }); again() })
    show(h('div', { class: 'row' }, h('button', { class: 'link', type: 'button', onclick: () => go(S.tab) }, '‹ ' + t('back')), h('span', { class: 'right' }, statusChip(job.status))),
      h('h1', { style: 'margin-top:6px' }, job.title),
      job.starts_at ? h('div', { class: 'muted' }, `${fDay(job.starts_at)} · ${fTime(job.starts_at)}${job.ends_at ? ' – ' + fTime(job.ends_at) : ''}`) : null,
      job.address ? h('div', { class: 'row', style: 'margin-top:10px' }, h('div', { class: 'grow' }, job.address), h('a', { class: 'btn soft sm', href: 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(job.address), target: '_blank', rel: 'noopener' }, t('directions'))) : null,
      h('div', { style: 'margin-top:16px' }, here ? [h('p', { class: 'chip ok' }, t('here')), h('div', { style: 'margin-top:10px' }, outBtn)] : S.shift || job.status === 'cancelled' ? null : inBtn),
      job.notes ? [sec(t('notes')), h('div', { class: 'card', style: 'white-space:pre-wrap' }, job.notes)] : null,
      job.staff.length ? [sec(t('people')), h('div', null, job.staff.map(s => s.name).join(', '))] : null,
      total ? [sec(t('checklist')), h('div', { class: 'row', style: 'margin-bottom:10px' }, h('div', { class: 'bar grow' }, prog), count), list] : null,
      sec(t('photos')), h('div', { class: 'pcols' }, photoGroup('before'), photoGroup('after')), h('div', { style: 'margin-top:12px' }, photoGroup('issue')),
      h('div', { class: 'stack gap' },
        job.status === 'in_progress' || job.status === 'scheduled' ? h('button', { class: 'btn ghost block', type: 'button', onclick: setStatus('done') }, t('markDone')) : null,
        job.status === 'done' ? h('button', { class: 'btn ghost block', type: 'button', onclick: setStatus('in_progress') }, t('reopen')) : null,
        S.me.role === 'manager' ? h('button', { class: 'btn soft block', type: 'button', onclick: () => jobForm(job, again) }, t('editJob')) : null))
  }
  const PHOTO_TONE = { before: 'navy', after: 'ok', issue: 'bad' }
  function photoTile(p, again) {
    return h('button', { class: 'ph', type: 'button', 'aria-label': `${t(p.kind)} · ${p.by} · ${fTime(p.at)}`, onclick: () => viewPhoto(p, again) }, p.url ? h('img', { src: p.url, alt: '', loading: 'lazy' }) : null, h('span', { class: 'chip' }, fTime(p.at)))
  }
  function viewPhoto(p, again) {
    const box = h('div', { id: 'view', onclick: e => { if (e.target === box) box.remove() } }, h('img', { src: p.url, alt: `${t(p.kind)} · ${p.by} · ${fDay(p.at)} ${fTime(p.at)}` }),
      h('button', { class: 'btn sm', type: 'button', onclick: () => box.remove() }, t('close')),
      h('div', { class: 'row', style: 'position:absolute;bottom:calc(16px + env(safe-area-inset-bottom));left:16px;right:16px;color:#fff' }, h('div', { class: 'grow small' }, `${t(p.kind)} · ${p.by} · ${fDay(p.at)} ${fTime(p.at)}`),
        S.me.role === 'manager' ? h('button', { class: 'btn sm out', type: 'button', onclick: e => busy(e.currentTarget, async () => { await api('photo-delete', { id: p.id }); box.remove(); again() }) }, t('deletePhoto')) : null))
    document.body.append(box)
  }
  // Shrink on the phone first: a 12-megapixel photo becomes a few hundred kilobytes, so it uploads on a weak signal
  async function shrink(file) {
    let src
    try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }) } catch {
      src = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file) })
    }
    const w = src.width || src.naturalWidth, hh = src.height || src.naturalHeight, k = Math.min(1, 1600 / Math.max(w, hh))
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(hh * k))
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', 0.82)
  }
  async function addPhoto(jobId, kind, file, grid, none, again, count) {
    const wait = h('div', { class: 'ph wait' }, t('uploading')); grid.append(wait); none.hidden = true
    try {
      const [image, at] = await Promise.all([shrink(file), locate()])
      const r = await api('photo', { jobId, kind, image, ...(at || {}) })
      wait.replaceWith(photoTile(r.photo, again))
      count.textContent = grid.querySelectorAll('.ph:not(.wait)').length
    } catch (e) { wait.remove(); none.hidden = grid.children.length > 0; oops(e && e.code ? e : { code: 'bad_photo' }) }
  }

  // ---------- my hours ----------
  async function viewHours(week = 0) {
    clearInterval(S.tick)
    let r
    try { r = await api('hours', { week }) } catch (e) { return oops(e) }
    if (S.tab !== 'hours') return
    wide(false)
    const seg = h('div', { class: 'seg' }, [[0, t('thisWeek')], [-1, t('lastWeek')]].map(([w, label]) => h('button', { type: 'button', class: w === week ? 'on' : '', onclick: () => viewHours(w) }, label)))
    show(h('h1', null, t('hours')), h('div', { style: 'margin-top:14px' }, seg),
      h('div', { class: 'card', style: 'margin-top:14px' }, h('div', { class: 'muted small' }, `${fDay(r.from)} – ${fDay(new Date(Date.parse(r.to) - 3600e3).toISOString())}`), h('div', { style: 'font:600 40px var(--serif);font-variant-numeric:lining-nums' }, fDur(r.minutes)), h('div', { class: 'muted small' }, `${hrs(r.minutes)} ${t('hrs').toLowerCase()}`)),
      r.shifts.length ? h('div', { class: 'card', style: 'margin-top:14px;padding:6px 16px' }, r.shifts.map(s => h('div', { class: 'row', style: 'padding:12px 0;border-top:1px solid var(--line)' },
        h('div', { class: 'grow' }, h('div', null, fDay(s.in)), h('div', { class: 'muted small' }, `${fTime(s.in)} – ${s.out ? fTime(s.out) : t('now')} · ${s.job || t('general')}`)),
        s.edited ? h('span', { class: 'chip' }, t('edited')) : null, h('strong', null, fDur(s.minutes))))) : h('p', { class: 'muted gap' }, t('noHours')))
  }

  // ---------- dashboard (managers) ----------
  async function viewOverview(quiet) {
    let r
    try { r = await api('overview') } catch (e) { if (!quiet && e.code !== 'signed_out') oops(e); return }
    if (S.tab !== 'overview' || document.getElementById('sheet')) return
    wide(true)
    const doneJobs = r.jobs.filter(j => j.status === 'done').length
    const tile = (k, v, sub, tone) => h('div', { class: 'card tile' + (tone ? ' ' + tone : '') }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v), h('div', { class: 'muted small' }, sub || '\u00a0'))
    const plural = (k, n) => t(k).replace('{n}', n).replace(/\((e?s)\)/g, (m, end) => (n === 1 ? '' : end))
    const flags = [
      ...r.flags.longOpen.map(name => t('fLong').replace('{name}', name)),
      r.flags.noLocation ? plural('fNoLoc', r.flags.noLocation) : null,
      r.flags.edited ? plural('fEdited', r.flags.edited) : null,
    ].filter(Boolean)
    const toTime = () => { manageTab = 'time'; go('manage') }
    const y = window.scrollY
    show(h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'muted small' }, fmt(r.now, { weekday: 'long', month: 'long', day: 'numeric' })), h('h1', null, t('overview'))), h('span', { class: 'muted small' }, `${t('updated')} ${fTime(r.now)}`)),
      h('div', { class: 'tiles', style: 'margin-top:18px' },
        tile(t('onClock'), r.onClock.length, r.onClock.length ? r.onClock.map(x => x.name.split(' ')[0]).slice(0, 4).join(', ') : null, r.onClock.length ? 'live' : ''),
        tile(t('jobsToday'), r.jobs.length, r.jobs.length ? t('doneOf').replace('{a}', doneJobs).replace('{b}', r.jobs.length) : null),
        tile(t('hoursWeek'), hrs(r.week.minutes), `${fDay(r.week.from)} – ${fDay(new Date(Date.parse(r.week.to) - 3600e3).toISOString())}`),
        tile(t('payWeek'), money(r.week.pay), t('payNote'))),
      h('div', { class: 'cols' },
        h('div', null,
          sec(t('onClock')),
          r.onClock.length ? h('div', { class: 'card', style: 'padding:4px 16px' }, r.onClock.map(x => h('div', { class: 'row line' },
            h('span', { class: 'dot', 'aria-hidden': 'true' }), h('div', { class: 'grow' }, h('strong', null, x.name), h('div', { class: 'muted small' }, `${x.job || t('general')} · ${t('since')} ${fTime(x.since)}`)),
            x.lat != null ? h('a', { class: 'small', href: mapLink(x.lat, x.lng), target: '_blank', rel: 'noopener' }, t('map')) : h('span', { class: 'chip warn', title: x.noLoc || '' }, t('noGps')), h('strong', null, fDur(x.minutes)))))
            : h('p', { class: 'muted' }, t('nobodyOn')),
          sec(t('jobsToday')),
          r.jobs.length ? h('div', { class: 'grid' }, r.jobs.map(jobCard)) : h('p', { class: 'muted' }, t('noJobsToday'))),
        h('div', null,
          h('div', { class: 'row' }, h('div', { class: 'grow' }, sec(t('byPerson'))), h('button', { class: 'link small', type: 'button', onclick: toTime }, t('seeAll'))),
          r.week.byPerson.length ? h('div', { class: 'card', style: 'padding:6px 12px' }, h('table', null, h('thead', null, h('tr', null, h('th', null, t('person')), h('th', { class: 'n' }, t('hrs')), h('th', { class: 'n' }, t('pay')))),
            h('tbody', null, r.week.byPerson.map(x => h('tr', null, h('td', null, x.name), h('td', { class: 'n' }, hrs(x.minutes)), h('td', { class: 'n' }, x.pay == null ? '–' : money(x.pay)))))))
            : h('p', { class: 'muted' }, t('noWeek')),
          sec(t('needsLook')),
          flags.length ? h('div', { class: 'card', style: 'padding:4px 16px' }, flags.map(f => h('button', { class: 'row line asbtn', type: 'button', onclick: toTime }, h('span', { class: 'dot warn', 'aria-hidden': 'true' }), h('span', { class: 'grow' }, f), h('span', { class: 'muted', 'aria-hidden': 'true' }, '›'))))
            : h('p', { class: 'muted' }, t('noFlags')),
          r.photos.length ? [sec(t('recentPhotos')), h('div', { class: 'photos four' }, r.photos.map(p => h('button', { class: 'ph', type: 'button', 'aria-label': `${p.job} · ${t(p.kind)} · ${p.by}`, title: `${p.job} · ${p.by} · ${fDay(p.at)} ${fTime(p.at)}`, onclick: () => viewJob(p.job_id) },
            p.url ? h('img', { src: p.url, alt: '', loading: 'lazy' }) : null, h('span', { class: 'chip ' + PHOTO_TONE[p.kind] }, t(p.kind)))))] : null)))
    if (quiet) window.scrollTo(0, y)
    // Keeps itself current while it is on screen
    clearInterval(S.tick); S.tick = setInterval(() => { if (!document.hidden) viewOverview(true) }, 60000)
  }

  // ---------- manage ----------
  let manageTab = 'people'
  function viewManage() {
    clearInterval(S.tick)
    const seg = h('div', { class: 'seg' }, [['people', t('staff')], ['jobs', t('jobs')], ['time', t('timesheets')]].map(([k, label]) => h('button', { type: 'button', class: k === manageTab ? 'on' : '', onclick: () => { manageTab = k; viewManage() } }, label)))
    const body = h('div', { style: 'margin-top:16px' })
    wide(true)
    show(h('h1', null, t('manage')), h('div', { class: 'segwrap', style: 'margin-top:14px' }, seg), body)
    ;({ people: managePeople, jobs: manageJobs, time: manageTime })[manageTab](body)
  }
  const stillOn = (body) => S.tab === 'manage' && body.isConnected

  async function managePeople(body) {
    let r
    try { r = await api('staff-list') } catch (e) { return oops(e) }
    S.staff = r.staff
    if (!stillOn(body)) return
    put(body, h('div', { class: 'actions' }, h('button', { class: 'btn block', type: 'button', onclick: () => personForm(null) }, '+ ' + t('addPerson'))),
      h('div', { class: 'grid cards', style: 'margin-top:14px' }, r.staff.map(p => h('button', { class: 'card tap', type: 'button', onclick: () => personForm(p) },
        h('div', { class: 'row' }, h('div', { class: 'grow' }, h('h3', null, p.name), h('div', { class: 'muted small' }, `${fPhone(p.phone)} · ${t('k_' + p.team)}${p.hourly_rate != null ? ' · ' + money(p.hourly_rate) + '/h' : ''}`)),
          p.role === 'manager' ? h('span', { class: 'chip navy' }, t('roleManager')) : null, !p.active ? h('span', { class: 'chip bad' }, t('inactive')) : null, p.locked ? h('span', { class: 'chip warn' }, t('locked')) : null)))))
  }
  const select = (options, value) => h('select', null, options.map(([v, label]) => h('option', { value: v, selected: v === value }, label)))
  function personForm(p) {
    const name = h('input', { type: 'text', value: p ? p.name : '', maxlength: 120 }), phone = h('input', { type: 'tel', inputmode: 'tel', value: p ? fPhone(p.phone) : '' })
    const team = select(['cleaning', 'property', 'office', 'rehab'].map(k => [k, t('k_' + k)]), p ? p.team : 'cleaning')
    const role = select([['staff', t('roleStaff')], ['manager', t('roleManager')]], p ? p.role : 'staff')
    const rate = h('input', { type: 'number', inputmode: 'decimal', min: 0, max: 1000, step: '0.01', value: p && p.hourly_rate != null ? p.hourly_rate : '' })
    const lang = select([['en', 'English'], ['es', 'Español']], p ? p.lang : 'en'), pin = pinInput('new-password')
    const active = h('input', { type: 'checkbox', checked: p ? p.active : true, style: 'width:22px;height:22px' })
    const save = h('button', { class: 'btn block', type: 'submit' }, t('save'))
    sheet(p ? t('editPerson') : t('addPerson'), h('form', { class: 'stack', onsubmit: e => {
      e.preventDefault()
      busy(save, async () => { await api('staff-save', { id: p ? p.id : undefined, name: name.value, phone: phone.value, team: team.value, role: role.value, hourly_rate: rate.value, lang: lang.value, pin: pin.value || undefined, active: active.checked }); closeSheet(); toast(t('saved')); viewManage() })
    } }, field(t('name'), name), field(t('phone'), phone), field(t('teamL'), team), field(t('role'), role), field(t('rate'), rate), field(t('language'), lang), field(p ? t('pinKeep') : t('pinNew'), pin),
      h('label', { class: 'row' }, active, h('span', null, t('active'))), save, h('button', { class: 'btn ghost block', type: 'button', onclick: closeSheet }, t('cancel'))))
  }

  async function manageJobs(body) {
    let r
    try { r = await api('jobs-list') } catch (e) { return oops(e) }
    if (!stillOn(body)) return
    put(body, h('div', { class: 'actions' }, h('button', { class: 'btn block', type: 'button', onclick: () => jobForm(null, viewManage) }, '+ ' + t('addJob'))), h('div', { class: 'grid cards', style: 'margin-top:14px' }, r.jobs.map(jobCard)))
  }
  async function jobForm(job, then) {
    if (!S.staff) { try { S.staff = (await api('staff-list')).staff } catch (e) { return oops(e) } }
    const title = h('input', { type: 'text', maxlength: 160, value: job ? job.title : '' }), address = h('input', { type: 'text', maxlength: 300, autocomplete: 'off', value: job ? job.address || '' : '' })
    const kind = select(['cleaning', 'property', 'office', 'rehab'].map(k => [k, t('k_' + k)]), job ? job.kind : 'cleaning')
    const starts = h('input', { type: 'datetime-local', value: job ? localInput(job.starts_at) : '' }), ends = h('input', { type: 'datetime-local', value: job ? localInput(job.ends_at) : '' })
    const status = select(['scheduled', 'in_progress', 'done', 'cancelled'].map(s => [s, t('s_' + s)]), job ? job.status : 'scheduled')
    const notes = h('textarea', { maxlength: 4000 }); notes.value = job ? job.notes || '' : ''
    const line = i => (i.es && i.es !== i.en ? `${i.en} | ${i.es}` : i.en)
    const items = h('textarea', { style: 'min-height:170px' }); items.value = job ? job.checklist.map(line).join('\n') : ''
    const on = new Set(job ? job.staff.map(s => s.id) : [])
    const who = h('div', { class: 'card', style: 'padding:6px 14px' }, S.staff.filter(p => p.active || on.has(p.id)).map(p => {
      const box = h('input', { type: 'checkbox', checked: on.has(p.id), style: 'width:22px;height:22px', onchange: () => { box.checked ? on.add(p.id) : on.delete(p.id) } })
      return h('label', { class: 'row', style: 'padding:10px 0' }, box, h('span', { class: 'grow' }, p.name), h('span', { class: 'muted small' }, t('k_' + p.team)))
    }))
    const save = h('button', { class: 'btn block', type: 'submit' }, t('save'))
    sheet(job ? t('editJob') : t('addJob'), h('form', { class: 'stack', onsubmit: e => {
      e.preventDefault()
      // A line that is unchanged keeps its id, so the ticks already made on it stay
      const old = job ? job.checklist : []
      const checklist = items.value.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [en, es] = l.split('|').map(x => x.trim()); const was = old.find(i => i.en === en); return { id: was ? was.id : undefined, en, es: es || (was && was.es !== was.en ? was.es : '') || en } })
      busy(save, async () => { await api('job-save', { id: job ? job.id : undefined, title: title.value, address: address.value, kind: kind.value, starts_at: starts.value, ends_at: ends.value, status: status.value, notes: notes.value, checklist, staffIds: [...on] }); closeSheet(); toast(t('saved')); then() })
    } }, field(t('title'), title), field(t('address'), address), field(t('kind'), kind), field(t('starts'), starts), field(t('ends'), ends), h('p', { class: 'muted small' }, t('leaveEmpty')),
      job ? field(t('status'), status) : null, field(t('notes'), notes), h('div', null, h('div', { class: 'small muted', style: 'font-weight:600' }, t('assign')), h('div', { style: 'margin-top:6px' }, who)),
      field(t('items'), items), h('p', { class: 'muted small' }, t('itemsHint')), h('button', { class: 'btn soft sm', type: 'button', onclick: () => { items.value = TURNOVER.map(([en, es]) => `${en} | ${es}`).join('\n') } }, t('useTemplate')),
      save, h('button', { class: 'btn ghost block', type: 'button', onclick: closeSheet }, t('cancel'))))
  }

  let range = null
  async function manageTime(body) {
    range = range || { from: weekDay(0), to: weekDay(6) }
    const from = h('input', { type: 'date', value: range.from }), to = h('input', { type: 'date', value: range.to })
    const out = h('div', { style: 'margin-top:14px' })
    const load = async () => {
      range = { from: from.value, to: to.value }
      let r
      try { r = await api('timesheet', range) } catch (e) { return oops(e) }
      if (!stillOn(body)) return
      const total = r.totals.reduce((n, x) => n + (x.pay || 0), 0)
      const where = (lat, lng, why) => (lat != null ? h('a', { href: mapLink(lat, lng), target: '_blank', rel: 'noopener' }, t('map')) : h('span', { class: 'muted', title: why || '' }, t('noGps')))
      put(out,
        r.shifts.length ? [h('div', { class: 'card', style: 'padding:6px 12px;overflow-x:auto' }, h('table', null, h('thead', null, h('tr', null, h('th', null, t('person')), h('th', { class: 'n' }, t('hrs')), h('th', { class: 'n' }, t('pay')))),
          h('tbody', null, r.totals.map(x => h('tr', null, h('td', null, x.name), h('td', { class: 'n' }, hrs(x.minutes)), h('td', { class: 'n' }, x.pay == null ? '–' : money(x.pay)))), h('tr', null, h('td', null, h('strong', null, t('total'))), h('td', { class: 'n' }, h('strong', null, hrs(r.totals.reduce((n, x) => n + x.minutes, 0)))), h('td', { class: 'n' }, h('strong', null, money(total))))))),
        h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'btn soft sm', type: 'button', onclick: () => exportCsv(r) }, t('exportCsv')), h('button', { class: 'btn soft sm', type: 'button', onclick: () => punchForm(null, load) }, '+ ' + t('addPunch'))),
        sec(t('punches')), h('div', { class: 'grid cards' }, r.shifts.map(s => h('button', { class: 'card tap', type: 'button', onclick: e => { if (e.target.tagName !== 'A') punchForm(s, load) } },
          h('div', { class: 'row' }, h('div', { class: 'grow' }, h('strong', null, s.name), h('div', { class: 'muted small' }, `${fDay(s.in)} · ${fTime(s.in)} – ${s.out ? fTime(s.out) : t('now')} · ${s.job || t('general')}`)), h('strong', null, fDur(s.minutes))),
          h('div', { class: 'small', style: 'margin-top:6px' }, `${t('in')}: `, where(s.in_lat, s.in_lng, s.in_no_loc), s.in_no_loc ? ` (${s.in_no_loc})` : '', ` · ${t('out')}: `, s.out ? where(s.out_lat, s.out_lng, s.out_no_loc) : '–', s.out_no_loc ? ` (${s.out_no_loc})` : ''),
          s.note ? h('div', { class: 'small muted', style: 'margin-top:4px' }, s.note) : null,
          s.edited ? h('div', { class: 'small', style: 'margin-top:6px' }, h('span', { class: 'chip' }, t('edited')), ` ${s.edited_by || ''}: ${s.edit_reason || ''}`) : null)))]
          : [h('p', { class: 'muted' }, t('noPunches')), h('button', { class: 'btn soft sm', type: 'button', onclick: () => punchForm(null, load) }, '+ ' + t('addPunch'))])
    }
    put(body, h('div', { class: 'range' }, h('div', { class: 'row' }, h('div', { class: 'grow' }, field(t('from'), from)), h('div', { class: 'grow' }, field(t('to'), to))), h('button', { class: 'btn soft block', style: 'margin-top:10px', type: 'button', onclick: load }, t('show'))), out)
    load()
  }
  async function punchForm(s, then) {
    if (!S.staff) { try { S.staff = (await api('staff-list')).staff } catch (e) { return oops(e) } }
    const who = select(S.staff.map(p => [p.id, p.name]), s ? s.staff_id : S.staff[0].id); who.disabled = Boolean(s)
    const cin = h('input', { type: 'datetime-local', value: s ? localInput(s.in) : '' }), cout = h('input', { type: 'datetime-local', value: s ? localInput(s.out) : '' })
    const brk = h('input', { type: 'number', inputmode: 'numeric', min: 0, max: 600, value: s ? s.break_min : 0 }), why = h('input', { type: 'text', maxlength: 500 })
    const save = h('button', { class: 'btn block', type: 'submit' }, t('save'))
    sheet(s ? t('editPunch') : t('addPunch'), h('form', { class: 'stack', onsubmit: e => {
      e.preventDefault()
      busy(save, async () => { await api('shift-save', { id: s ? s.id : undefined, staffId: who.value, in: cin.value, out: cout.value, break_min: brk.value, reason: why.value }); closeSheet(); toast(t('saved')); then() })
    } }, field(t('person'), who), field(t('in'), cin), field(t('out'), cout), field(t('breakMin'), brk), field(t('why'), why), save, h('button', { class: 'btn ghost block', type: 'button', onclick: closeSheet }, t('cancel'))))
  }
  function exportCsv(r) {
    const rate = Object.fromEntries(r.totals.map(x => [x.staff_id, x.rate]))
    const cell = v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : /^[=+\-@]/.test(s) ? "'" + s : s } // a leading = + - @ would run as a formula in a spreadsheet
    const at = (lat, lng, why) => (lat != null ? `${lat},${lng}` : why || '')
    const rows = [['Name', 'Date', 'In', 'Out', 'Unpaid break (min)', 'Hours', 'Rate', 'Pay', 'Job', 'In location', 'Out location', 'Note', 'Edited by', 'Edit reason']]
    for (const s of r.shifts) {
      const rt = rate[s.staff_id]
      rows.push([s.name, dayKey(s.in), localInput(s.in).slice(11), s.out ? localInput(s.out).slice(11) : '', s.break_min, hrs(s.minutes), rt == null ? '' : rt.toFixed(2), rt == null ? '' : (s.minutes / 60 * rt).toFixed(2), s.job || '', at(s.in_lat, s.in_lng, s.in_no_loc), s.out ? at(s.out_lat, s.out_lng, s.out_no_loc) : '', s.note || '', s.edited_by || '', s.edit_reason || ''])
    }
    const a = h('a', { href: URL.createObjectURL(new Blob(['﻿' + rows.map(x => x.map(cell).join(',')).join('\r\n')], { type: 'text/csv' })), download: `nexomes-timesheet-${range.from}-to-${range.to}.csv` })
    document.body.append(a); a.click(); a.remove()
  }

  // ---------- account ----------
  function viewAccount() {
    clearInterval(S.tick); wide(false)
    const oldPin = pinInput(), newPin = pinInput('new-password'), save = h('button', { class: 'btn soft block', type: 'submit' }, t('changePin'))
    show(h('h1', null, t('account')), h('div', { class: 'card', style: 'margin-top:14px' }, h('h3', null, S.me.name), h('div', { class: 'muted small' }, `${fPhone(S.me.phone)} · ${t('k_' + S.me.team)}`)),
      sec(t('language')), h('div', { class: 'seg' }, [['en', 'English'], ['es', 'Español']].map(([l, label]) => h('button', { type: 'button', class: S.lang === l ? 'on' : '', onclick: () => { chooseLang(l); api('lang', { lang: l }).catch(() => {}); go('account') } }, label))),
      sec(t('changePin')), h('form', { class: 'stack', onsubmit: e => { e.preventDefault(); busy(save, async () => { await api('change-pin', { oldPin: oldPin.value, newPin: newPin.value }); oldPin.value = newPin.value = ''; toast(t('saved')) }) } }, field(t('oldPin'), oldPin), field(t('newPin'), newPin), save),
      h('p', { class: 'muted small gap' }, t('homeTip')), h('button', { class: 'btn ghost block gap', type: 'button', onclick: () => signOut(false) }, t('signOut')))
  }

  // ---------- start ----------
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !S.me || !S.notice || document.getElementById('sheet')) return
    if (S.tab === 'today' && document.getElementById('timer') !== null) viewToday()
    if (S.tab === 'overview' && document.querySelector('.tiles')) viewOverview(true)
  })
  async function boot() {
    setLang(S.lang)
    try {
      if (S.token) { const r = await api('me'); S.me = r.me; S.notice = r.notice; S.shift = r.shift; if (r.me.lang && !store.get('nxteam.lang')) setLang(r.me.lang); return S.notice ? start() : viewNotice() }
      const s = await api('status')
      s.needsSetup ? viewSetup() : viewLogin()
    } catch (e) {
      if (e.code === 'signed_out') return
      viewLogin(); oops(e)
    }
  }
  boot()
})()
