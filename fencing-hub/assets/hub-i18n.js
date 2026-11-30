/* Team Saudi Fencing hub — shared i18n (EN / AR). Plain var globals, no framework.
 *
 * !! AR strings need native-speaker review before release. !!
 *
 * API
 *   HUB_LANG                 current language ('en' | 'ar')
 *   hubT(key, vars)          lookup with {name} placeholders; falls back to EN, then to the key itself
 *   hubOpt(prefix, value)    hubT(prefix + '.' + value) when that key exists, otherwise the raw value
 *                            (used for stored values such as locations / programmes: the stored value never changes)
 *   hubSetLang('en'|'ar')    store in localStorage 'hub.lang', re-apply, fire 'hub:lang'
 *   hubApplyLang()           set <html lang/dir>; translate [data-i18n] (textContent), [data-i18n-placeholder],
 *                            [data-i18n-title], [data-i18n-alt], [data-i18n-aria] (aria-label); mark the language
 *                            toggle; fire window event 'hub:lang' so pages can re-render dynamic content
 *   hubFmtDate(iso, style)   'long' | 'short' | 'day'; Gregorian calendar and Western digits in both languages
 *
 * Toggle markup (any page): <button data-lang="en">EN</button> <button data-lang="ar">عربي</button>
 * inside <div class="hub-lang">. Clicks are handled here (delegated), no page code needed.
 *
 * Keys are namespaced: common.*  att.*  rep.*  csv.*  login.*  per.*
 * Team names (Senior, U20, U17, U14), athlete names, session titles and notes are never translated.
 */
var HUB_LANG_KEY = 'hub.lang';
var HUB_LANG = 'en';

var HUB_STRINGS = {
  en: {
    /* ── common ── */
    'common.all': 'All',
    'common.home': 'Home',
    'common.language': 'Language',
    'common.loading': 'Loading…',
    'common.coach': 'Coach',
    'common.athlete': 'Athlete',
    'common.epeeTeam': 'Epee Team',
    'common.roleHead': 'Head Coach view',
    'common.roleAssistant': 'Assistant Coach view',
    'common.fencing': 'Fencing',
    'common.sc': 'S&C',
    'common.noTeam': 'No team',
    'common.logoAlt': 'Team Saudi',
    'common.unknownError': 'unknown error',
    'common.accountError': 'Could not load your account. Please reload the page or sign in again.',
    'common.noOrg': 'Your account has no organisation.',
    'common.athletesError': 'Could not load athletes: {err}',
    'common.coachesOnly': 'This app is for coaches',
    'common.signedInAs': 'Signed in as {email}.',
    'common.useCoachAccount': 'Please sign in with a coach or assistant coach account.',
    'common.signOut': 'Sign out',
    'common.unmarked': 'Unmarked',
    'common.loc.Dammam': 'Dammam',
    'common.loc.Riyadh': 'Riyadh',
    'common.prog.SOTC': 'SOTC',
    'common.prog.C': 'C athlete',
    'common.prog.Academy': 'Academy',
    'common.mark.P.name': 'Present',
    'common.mark.P.btn': 'P',
    'common.mark.P.cell': 'P',
    'common.mark.L.name': 'Late',
    'common.mark.L.btn': 'L',
    'common.mark.L.cell': 'L',
    'common.mark.E.name': 'Excused',
    'common.mark.E.btn': 'E',
    'common.mark.E.cell': 'E',
    'common.mark.I.name': 'Injured / modified',
    'common.mark.I.btn': 'I',
    'common.mark.I.cell': 'I',
    'common.mark.A.name': 'Absent',
    'common.mark.A.btn': 'A',
    'common.mark.A.cell': 'A',
    /* ── attendance (take) ── */
    'att.docTitle': 'Attendance – Team Saudi Fencing',
    'att.title': 'Attendance',
    'att.tabTake': 'Take attendance',
    'att.tabReports': 'Reports',
    'att.navLabel': 'Attendance sections',
    'att.breadcrumb': 'Breadcrumb',
    'att.category': 'Category',
    'att.prevDay': 'Previous day',
    'att.nextDay': 'Next day',
    'att.today': 'Today',
    'att.date': 'Date',
    'att.sessions': 'Sessions',
    'att.newSession': '+ New session',
    'att.newSessionH': 'New session',
    'att.athletesRegion': 'Athletes',
    'att.loadError': 'Could not load: {err}',
    'att.noSessionsAll': 'No sessions recorded for this date. Use "+ New session".',
    'att.noSessionsCat': 'No sessions recorded for {cat} on this date. Use "+ New session".',
    'att.selectOrNew': 'Select a session, or add a new one.',
    'att.fTitle': 'Title (required)',
    'att.fTitleAria': 'Title',
    'att.fTime': 'Time',
    'att.fLocation': 'Location',
    'att.fType': 'Type',
    'att.sessionType': 'Session type',
    'att.allTeams': 'All teams',
    'att.taken': 'Taken · {n} marked',
    'att.unsaved': 'Unsaved',
    'att.note': 'Note',
    'att.noteFor': 'Note for {name}',
    'att.statusFor': 'Status for {name}',
    'att.markAria': '{mark} — {name}',
    'att.noAthletesCat': 'No athletes in {cat}.',
    'att.noAthletes': 'No athletes found.',
    'att.save': 'Save',
    'att.saving': 'Saving…',
    'att.saved': 'Saved',
    'att.saveFailed': 'Save failed: {err}',
    'att.enterTitle': 'Enter a title.',
    'att.confirmDiscard': 'You have unsaved changes for this session. Discard them?',
    'att.unmarked1': '1 athlete is unmarked. Save anyway?',
    'att.unmarkedN': '{n} athletes are unmarked. Save anyway?',
    /* ── reports ── */
    'rep.docTitle': 'Attendance Reports – Team Saudi Fencing',
    'rep.filters': 'Filters',
    'rep.period': 'Period',
    'rep.p30': 'Last 30 days',
    'rep.pWeek': 'This week',
    'rep.pMonth': 'This month',
    'rep.pCustom': 'Custom',
    'rep.from': 'From',
    'rep.to': 'To',
    'rep.team': 'Team',
    'rep.programme': 'Programme',
    'rep.session': 'Session',
    'rep.exclE': 'Exclude excused (E)',
    'rep.reset': 'Reset',
    'rep.filtered': 'Filtered:',
    'rep.exclSummary': 'excluding excused',
    'rep.denied': 'Reports are available to head coaches.',
    'rep.deniedAria': 'Reports unavailable',
    'rep.badRange': 'Choose a valid date range (From must not be after To).',
    'rep.loadError': 'Could not load attendance records: {err}',
    'rep.cOverall': 'Overall rate',
    'rep.cAttCnt': 'attended ÷ counted',
    'rep.cHeld': 'Sessions held',
    'rep.cHeldSub': '{f} fencing / {s} S&C',
    'rep.cAthletes': 'Athletes in selection',
    'rep.cBelow': 'Athletes below 80%',
    'rep.cInjuredSub': 'I marks in period',
    'rep.register': 'Register',
    'rep.legendFencing': 'Fencing session (column underline)',
    'rep.legendSC': 'S&C session (column underline)',
    'rep.hAthlete': 'Athlete',
    'rep.hFencing': 'Fencing %',
    'rep.hSC': 'S&C %',
    'rep.hTotal': 'Total %',
    'rep.gridLatest': 'Showing the latest {max} of {n} sessions. Percentages cover all {n}.',
    'rep.gridNoAthletes': 'No athletes match the selected filters.',
    'rep.gridNoRecords': 'No attendance records in this period.',
    'rep.attention': 'Needs attention',
    'rep.attnNone': 'Nobody needs attention in this selection.',
    'rep.attnPct': '{pct} attendance',
    'rep.attnI1': '1 injured / modified session',
    'rep.attnIN': '{n} injured / modified sessions',
    'rep.byGroup': 'By group',
    'rep.groupNone': 'No group data in this selection.',
    'rep.defs': 'Definitions',
    'rep.defAttT': 'Attended',
    'rep.defAtt': '= P, L or I (I = attended with a modified plan).',
    'rep.defCntT': 'Counted',
    'rep.defCnt': '= any mark (P, L, I, E, A). An unmarked athlete is not counted for that session.',
    'rep.defRateT': 'Rate',
    'rep.defRate': '= attended ÷ counted. With the toggle on, the denominator is counted minus E.',
    'rep.defNote': 'With athlete filters active, only sessions where at least one selected athlete is marked are listed. Fencing / S&C follows the type saved on each record.',
    'rep.expSummary': 'Export summary',
    'rep.expLog': 'Export detailed log',
    /* ── periodization (category plans) ── */
    'per.docTitle': 'Category plans – Team Saudi Fencing',
    'per.title': 'Periodization',
    'per.heading': 'Category plans',
    'per.note': 'Weekly plans are edited in ADA Sports. Plans follow each athlete\'s category.',
    'per.openAda': 'Open in ADA Sports',
    'per.refreshNote': 'ADA Sports shows the change after a refresh.',
    'per.viewOnly': 'Assistant coaches can view plans. Only head coaches can assign or apply them.',
    'per.noTemplates': 'No plans exist yet. Create one in ADA Sports (Season Plan, Manage Templates).',
    'per.plan': 'Plan',
    'per.planNone': 'No plan assigned',
    'per.pickPlan': 'Select a plan…',
    'per.optNone': 'No plan',
    'per.assign': 'Save plan',
    'per.athletes': 'Athletes',
    'per.noAthletes': 'No athletes in this category.',
    'per.sFollows': 'Follows {name}',
    'per.sFollowsDefault': 'Follows default ({name})',
    'per.sDifferent': 'Different plan: {name}',
    'per.sNone': 'No plan',
    'per.sFork': 'Personal plan (fork)',
    'per.sMissing': 'Missing plan',
    'per.sOwn': 'Plan: {name}',
    'per.sUnknown': 'Could not check personal plan',
    'per.apply': 'Apply plan to athletes',
    'per.upToDate': 'All athletes already follow this plan.',
    'per.confirmAssign': 'Set "{plan}" as the {cat} plan?',
    'per.confirmAssignMove': '"{plan}" is currently the {other} plan. Assigning it to {cat} removes it from {other}. Continue?',
    'per.confirmClear': 'Remove the {cat} plan? Athletes keep their current plan.',
    'per.confirmApply1': 'Apply "{plan}" to 1 athlete in {cat}? Personal plans (forks) are skipped.',
    'per.confirmApplyN': 'Apply "{plan}" to {n} athletes in {cat}? Personal plans (forks) are skipped.',
    'per.assigned': 'Plan saved for {cat}.',
    'per.cleared': 'Plan removed for {cat}.',
    'per.applied': 'Applied to {n} athletes.',
    'per.appliedSkipped': 'Skipped {n} personal plans (forks).',
    'per.failed': 'Could not save: {err}',
    'per.loadError': 'Could not load plans: {err}',
    'per.noCategory': '{n} athletes have no category.',
    'per.noCategory1': '1 athlete has no category.',
    'per.groupsLink': 'Set it in Athlete Groups',
    'per.dupWarn': 'More than one plan is marked for this category; the first one is used.',
    'per.defaultTag': '(default)',
    /* ── csv headers ── */
    'csv.fAtt': 'Fencing attended',
    'csv.fCnt': 'Fencing counted',
    'csv.sAtt': 'S&C attended',
    'csv.sCnt': 'S&C counted',
    'csv.sessionTitle': 'Session title',
    'csv.mark': 'Mark',
    /* ── login ── */
    'login.docTitle': 'Sign in – Team Saudi Attendance',
    'login.sub': 'Team Saudi Fencing · coaches',
    'login.email': 'Email',
    'login.password': 'Password',
    'login.signin': 'Sign in',
    'login.forgot': 'Forgot password?',
    'login.foot': 'Accounts are created in ADA Sports. There is no sign-up here.',
    'login.enterBoth': 'Enter your email and password.',
    'login.signingIn': 'Signing in…',
    'login.signedIn': 'Signed in. Opening…',
    'login.errBad': 'Incorrect email or password.',
    'login.errEmail': 'Enter a valid email address.',
    'login.errDisabled': 'This account has been disabled.',
    'login.errMany': 'Too many attempts. Wait a few minutes or reset your password.',
    'login.errNetwork': 'No connection. Check your network and try again.',
    'login.errGeneric': 'Could not sign in. Please try again.',
    'login.enterEmailFirst': 'Enter your email above, then tap "Forgot password?".',
    'login.resetSent': 'If an account exists for that email, a reset link has been sent.'
  },
  ar: {
    /* ── common ── */
    'common.all': 'الكل',
    'common.home': 'الرئيسية',
    'common.language': 'اللغة',
    'common.loading': 'جارٍ التحميل…',
    'common.coach': 'المدرب',
    'common.athlete': 'لاعب',
    'common.epeeTeam': 'فريق الإيبيه',
    'common.roleHead': 'عرض المدرب الرئيسي',
    'common.roleAssistant': 'عرض المدرب المساعد',
    'common.fencing': 'المبارزة',
    'common.sc': 'القوة والتكييف',
    'common.noTeam': 'بلا فريق',
    'common.logoAlt': 'فريق السعودية',
    'common.unknownError': 'خطأ غير معروف',
    'common.accountError': 'تعذّر تحميل حسابك. يُرجى إعادة تحميل الصفحة أو تسجيل الدخول مجددًا.',
    'common.noOrg': 'حسابك غير مرتبط بأي منظمة.',
    'common.athletesError': 'تعذّر تحميل اللاعبين: {err}',
    'common.coachesOnly': 'هذا التطبيق مخصص للمدربين',
    'common.signedInAs': 'تم تسجيل الدخول باسم {email}.',
    'common.useCoachAccount': 'يُرجى تسجيل الدخول بحساب مدرب أو مدرب مساعد.',
    'common.signOut': 'تسجيل الخروج',
    'common.unmarked': 'غير مسجَّل',
    'common.loc.Dammam': 'الدمام',
    'common.loc.Riyadh': 'الرياض',
    'common.prog.SOTC': 'SOTC',
    'common.prog.C': 'لاعب فئة C',
    'common.prog.Academy': 'الأكاديمية',
    'common.mark.P.name': 'حاضر',
    'common.mark.P.btn': 'حاضر',
    'common.mark.P.cell': 'ح',
    'common.mark.L.name': 'متأخر',
    'common.mark.L.btn': 'متأخر',
    'common.mark.L.cell': 'م',
    'common.mark.E.name': 'بعذر',
    'common.mark.E.btn': 'بعذر',
    'common.mark.E.cell': 'ب',
    'common.mark.I.name': 'مصاب / بخطة معدّلة',
    'common.mark.I.btn': 'مصاب',
    'common.mark.I.cell': 'ص',
    'common.mark.A.name': 'غائب',
    'common.mark.A.btn': 'غائب',
    'common.mark.A.cell': 'غ',
    /* ── attendance (take) ── */
    'att.docTitle': 'الحضور – فريق السعودية للمبارزة',
    'att.title': 'الحضور',
    'att.tabTake': 'تسجيل الحضور',
    'att.tabReports': 'التقارير',
    'att.navLabel': 'أقسام الحضور',
    'att.breadcrumb': 'مسار التنقل',
    'att.category': 'الفئة',
    'att.prevDay': 'اليوم السابق',
    'att.nextDay': 'اليوم التالي',
    'att.today': 'اليوم',
    'att.date': 'التاريخ',
    'att.sessions': 'الحصص',
    'att.newSession': '+ حصة جديدة',
    'att.newSessionH': 'حصة جديدة',
    'att.athletesRegion': 'اللاعبون',
    'att.loadError': 'تعذّر التحميل: {err}',
    'att.noSessionsAll': 'لا توجد حصص مسجّلة لهذا التاريخ. استخدم «+ حصة جديدة».',
    'att.noSessionsCat': 'لا توجد حصص مسجّلة للفئة {cat} في هذا التاريخ. استخدم «+ حصة جديدة».',
    'att.selectOrNew': 'اختر حصة، أو أضف حصة جديدة.',
    'att.fTitle': 'العنوان (مطلوب)',
    'att.fTitleAria': 'العنوان',
    'att.fTime': 'الوقت',
    'att.fLocation': 'الموقع',
    'att.fType': 'النوع',
    'att.sessionType': 'نوع الحصة',
    'att.allTeams': 'كل الفرق',
    'att.taken': 'تم التسجيل · {n}',
    'att.unsaved': 'غير محفوظ',
    'att.note': 'ملاحظة',
    'att.noteFor': 'ملاحظة لـ {name}',
    'att.statusFor': 'حالة {name}',
    'att.markAria': '{mark} — {name}',
    'att.noAthletesCat': 'لا يوجد لاعبون في الفئة {cat}.',
    'att.noAthletes': 'لم يتم العثور على لاعبين.',
    'att.save': 'حفظ',
    'att.saving': 'جارٍ الحفظ…',
    'att.saved': 'تم الحفظ',
    'att.saveFailed': 'فشل الحفظ: {err}',
    'att.enterTitle': 'أدخل عنوانًا.',
    'att.confirmDiscard': 'لديك تغييرات غير محفوظة لهذه الحصة. هل تريد تجاهلها؟',
    'att.unmarked1': 'لاعب واحد لم يُسجَّل حضوره. هل تريد الحفظ على أي حال؟',
    'att.unmarkedN': 'عدد اللاعبين غير المسجَّل حضورهم: {n}. هل تريد الحفظ على أي حال؟',
    /* ── reports ── */
    'rep.docTitle': 'تقارير الحضور – فريق السعودية للمبارزة',
    'rep.filters': 'عوامل التصفية',
    'rep.period': 'الفترة',
    'rep.p30': 'آخر 30 يومًا',
    'rep.pWeek': 'هذا الأسبوع',
    'rep.pMonth': 'هذا الشهر',
    'rep.pCustom': 'مخصصة',
    'rep.from': 'من',
    'rep.to': 'إلى',
    'rep.team': 'الفريق',
    'rep.programme': 'البرنامج',
    'rep.session': 'الحصة',
    'rep.exclE': 'استبعاد الغياب بعذر',
    'rep.reset': 'إعادة تعيين',
    'rep.filtered': 'مُصفّى:',
    'rep.exclSummary': 'باستثناء الغياب بعذر',
    'rep.denied': 'التقارير متاحة للمدربين الرئيسيين فقط.',
    'rep.deniedAria': 'التقارير غير متاحة',
    'rep.badRange': 'اختر نطاق تواريخ صالحًا (يجب ألا يكون تاريخ «من» بعد تاريخ «إلى»).',
    'rep.loadError': 'تعذّر تحميل سجلات الحضور: {err}',
    'rep.cOverall': 'النسبة الإجمالية',
    'rep.cAttCnt': 'الحضور ÷ المحتسب',
    'rep.cHeld': 'الحصص المنفّذة',
    'rep.cHeldSub': '{f} مبارزة / {s} قوة وتكييف',
    'rep.cAthletes': 'اللاعبون في التحديد',
    'rep.cBelow': 'لاعبون دون 80%',
    'rep.cInjuredSub': 'علامات «مصاب» في الفترة',
    'rep.register': 'السجل',
    'rep.legendFencing': 'حصة مبارزة (خط تحت العمود)',
    'rep.legendSC': 'حصة قوة وتكييف (خط تحت العمود)',
    'rep.hAthlete': 'اللاعب',
    'rep.hFencing': 'المبارزة %',
    'rep.hSC': 'القوة والتكييف %',
    'rep.hTotal': 'الإجمالي %',
    'rep.gridLatest': 'عرض آخر {max} من أصل {n} حصة. النسب تشمل جميع الحصص ({n}).',
    'rep.gridNoAthletes': 'لا يوجد لاعبون يطابقون عوامل التصفية المحددة.',
    'rep.gridNoRecords': 'لا توجد سجلات حضور في هذه الفترة.',
    'rep.attention': 'يحتاج إلى متابعة',
    'rep.attnNone': 'لا أحد يحتاج إلى متابعة ضمن هذا التحديد.',
    'rep.attnPct': 'نسبة الحضور {pct}',
    'rep.attnI1': 'حصة واحدة بإصابة / بخطة معدّلة',
    'rep.attnIN': 'عدد الحصص بإصابة / بخطة معدّلة: {n}',
    'rep.byGroup': 'حسب المجموعة',
    'rep.groupNone': 'لا توجد بيانات مجموعات ضمن هذا التحديد.',
    'rep.defs': 'التعريفات',
    'rep.defAttT': 'الحضور',
    'rep.defAtt': '= حاضر أو متأخر أو مصاب (المصاب = حضر بخطة تدريب معدّلة).',
    'rep.defCntT': 'المحتسب',
    'rep.defCnt': '= أي علامة (حاضر، متأخر، مصاب، بعذر، غائب). اللاعب غير المسجَّل لا يُحتسب في تلك الحصة.',
    'rep.defRateT': 'النسبة',
    'rep.defRate': '= الحضور ÷ المحتسب. عند تفعيل الخيار يكون المقام هو المحتسب مطروحًا منه الغياب بعذر.',
    'rep.defNote': 'عند تفعيل عوامل تصفية اللاعبين تُعرض فقط الحصص التي سُجّلت فيها علامة لأحد اللاعبين المحددين على الأقل. تتبع المبارزة / القوة والتكييف النوع المحفوظ في كل سجل.',
    'rep.expSummary': 'تصدير الملخص',
    'rep.expLog': 'تصدير السجل التفصيلي',
    /* ── periodization (category plans) ── */
    'per.docTitle': 'خطط الفئات – فريق السعودية للمبارزة',
    'per.title': 'التخطيط الدوري',
    'per.heading': 'خطط الفئات',
    'per.note': 'تُعدَّل الخطط الأسبوعية في ADA Sports. تتبع الخطط فئة كل لاعب.',
    'per.openAda': 'فتح في ADA Sports',
    'per.refreshNote': 'يعرض ADA Sports التغيير بعد التحديث.',
    'per.viewOnly': 'يمكن للمدربين المساعدين عرض الخطط فقط. التعيين والتطبيق للمدرب الرئيسي.',
    'per.noTemplates': 'لا توجد خطط بعد. أنشئ خطة في ADA Sports (خطة الموسم، إدارة القوالب).',
    'per.plan': 'الخطة',
    'per.planNone': 'لا توجد خطة معيّنة',
    'per.pickPlan': 'اختر خطة…',
    'per.optNone': 'بلا خطة',
    'per.assign': 'حفظ الخطة',
    'per.athletes': 'اللاعبون',
    'per.noAthletes': 'لا يوجد لاعبون في هذه الفئة.',
    'per.sFollows': 'يتبع {name}',
    'per.sFollowsDefault': 'يتبع الخطة الافتراضية ({name})',
    'per.sDifferent': 'خطة مختلفة: {name}',
    'per.sNone': 'بلا خطة',
    'per.sFork': 'خطة شخصية (نسخة مستقلة)',
    'per.sMissing': 'الخطة مفقودة',
    'per.sOwn': 'الخطة: {name}',
    'per.sUnknown': 'تعذّر التحقق من الخطة الشخصية',
    'per.apply': 'تطبيق الخطة على اللاعبين',
    'per.upToDate': 'جميع اللاعبين يتبعون هذه الخطة بالفعل.',
    'per.confirmAssign': 'تعيين «{plan}» كخطة الفئة {cat}؟',
    'per.confirmAssignMove': 'الخطة «{plan}» هي حاليًا خطة الفئة {other}. تعيينها للفئة {cat} سيزيلها من {other}. هل تريد المتابعة؟',
    'per.confirmClear': 'إزالة خطة الفئة {cat}؟ يحتفظ اللاعبون بخطتهم الحالية.',
    'per.confirmApply1': 'تطبيق «{plan}» على لاعب واحد في الفئة {cat}؟ يتم تخطي الخطط الشخصية.',
    'per.confirmApplyN': 'تطبيق «{plan}» على {n} لاعبين في الفئة {cat}؟ يتم تخطي الخطط الشخصية.',
    'per.assigned': 'تم حفظ خطة الفئة {cat}.',
    'per.cleared': 'تمت إزالة خطة الفئة {cat}.',
    'per.applied': 'تم التطبيق. عدد اللاعبين: {n}.',
    'per.appliedSkipped': 'تم تخطي {n} من الخطط الشخصية.',
    'per.failed': 'تعذّر الحفظ: {err}',
    'per.loadError': 'تعذّر تحميل الخطط: {err}',
    'per.noCategory': 'عدد اللاعبين بلا فئة: {n}.',
    'per.noCategory1': 'لاعب واحد بلا فئة.',
    'per.groupsLink': 'حدّد الفئة في مجموعات اللاعبين',
    'per.dupWarn': 'هناك أكثر من خطة معلّمة لهذه الفئة؛ تُستخدم الأولى.',
    'per.defaultTag': '(افتراضية)',
    /* ── csv headers ── */
    'csv.fAtt': 'حضور المبارزة',
    'csv.fCnt': 'المحتسب في المبارزة',
    'csv.sAtt': 'حضور القوة والتكييف',
    'csv.sCnt': 'المحتسب في القوة والتكييف',
    'csv.sessionTitle': 'عنوان الحصة',
    'csv.mark': 'العلامة',
    /* ── login ── */
    'login.docTitle': 'تسجيل الدخول – حضور فريق السعودية',
    'login.sub': 'فريق السعودية للمبارزة · المدربون',
    'login.email': 'البريد الإلكتروني',
    'login.password': 'كلمة المرور',
    'login.signin': 'تسجيل الدخول',
    'login.forgot': 'نسيت كلمة المرور؟',
    'login.foot': 'تُنشأ الحسابات في ADA Sports. لا يوجد تسجيل جديد هنا.',
    'login.enterBoth': 'أدخل بريدك الإلكتروني وكلمة المرور.',
    'login.signingIn': 'جارٍ تسجيل الدخول…',
    'login.signedIn': 'تم تسجيل الدخول. جارٍ الفتح…',
    'login.errBad': 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
    'login.errEmail': 'أدخل بريدًا إلكترونيًا صالحًا.',
    'login.errDisabled': 'تم تعطيل هذا الحساب.',
    'login.errMany': 'محاولات كثيرة. انتظر بضع دقائق أو أعد تعيين كلمة المرور.',
    'login.errNetwork': 'لا يوجد اتصال. تحقق من الشبكة وحاول مرة أخرى.',
    'login.errGeneric': 'تعذّر تسجيل الدخول. يُرجى المحاولة مرة أخرى.',
    'login.enterEmailFirst': 'أدخل بريدك الإلكتروني أعلاه ثم اضغط «نسيت كلمة المرور؟».',
    'login.resetSent': 'إذا كان هناك حساب بهذا البريد، فقد أُرسل رابط إعادة التعيين.'
  }
};

function hubT(key, vars) {
  var d = HUB_STRINGS[HUB_LANG] || {};
  var s = d[key];
  if (s == null) s = HUB_STRINGS.en[key];
  if (s == null) return key;
  if (vars) s = s.replace(/\{(\w+)\}/g, function (m, n) { return vars[n] != null ? vars[n] : m; });
  return s;
}

function hubOpt(prefix, value) {
  var k = prefix + '.' + value;
  return HUB_STRINGS.en[k] != null ? hubT(k) : value;
}

/* Gregorian calendar + Western digits in both languages; Arabic month/day names in AR. */
function hubFmtDate(iso, style) {
  try {
    var p = String(iso).split('-');
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    if (isNaN(d.getTime())) return String(iso);
    var opts = style === 'long' ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
             : style === 'day' ? { weekday: 'short', day: 'numeric', month: 'short' }
             : { day: 'numeric', month: 'short', year: 'numeric' };
    var loc = HUB_LANG === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB';
    return new Intl.DateTimeFormat(loc, opts).format(d);
  } catch (e) { return String(iso); }
}

function hubStoredLang() {
  try { var v = window.localStorage.getItem(HUB_LANG_KEY); if (v === 'en' || v === 'ar') return v; } catch (e) {}
  return 'en';
}

function hubApplyLang() {
  var root = document.documentElement;
  root.lang = HUB_LANG;
  root.dir = HUB_LANG === 'ar' ? 'rtl' : 'ltr';
  var maps = [['data-i18n', 'textContent'], ['data-i18n-placeholder', 'placeholder'], ['data-i18n-title', 'title'],
              ['data-i18n-alt', 'alt'], ['data-i18n-aria', 'aria-label']];
  maps.forEach(function (m) {
    var nodes = document.querySelectorAll('[' + m[0] + ']');
    for (var i = 0; i < nodes.length; i++) {
      var v = hubT(nodes[i].getAttribute(m[0]));
      if (m[1] === 'aria-label') nodes[i].setAttribute('aria-label', v); else nodes[i][m[1]] = v;
    }
  });
  var btns = document.querySelectorAll('[data-lang]');
  for (var j = 0; j < btns.length; j++) {
    var on = btns[j].getAttribute('data-lang') === HUB_LANG;
    btns[j].className = btns[j].className.replace(/\s*\bon\b/g, '') + (on ? ' on' : '');
    btns[j].setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  window.dispatchEvent(new CustomEvent('hub:lang', { detail: { lang: HUB_LANG } }));
}

function hubSetLang(l) {
  if (l !== 'en' && l !== 'ar') return;
  HUB_LANG = l;
  try { window.localStorage.setItem(HUB_LANG_KEY, l); } catch (e) {}
  hubApplyLang();
}

(function () {
  HUB_LANG = hubStoredLang();
  document.documentElement.lang = HUB_LANG;                  // set early so the first paint already has the right direction
  document.documentElement.dir = HUB_LANG === 'ar' ? 'rtl' : 'ltr';
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-lang]') : null;
    if (b) hubSetLang(b.getAttribute('data-lang'));
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hubApplyLang);
  else hubApplyLang();
})();
