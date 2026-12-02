// Arabic / English strings. t('key', {param}) with {param} placeholders.
const dict = {
  ar: {
    brand_tag: 'أناقة بسيطة. شخصية واضحة.',
    nav_studio: 'الاستوديو', nav_shop: 'المتجر', nav_looks: 'الإطلالات', nav_track: 'تتبّعي طلبك', nav_account: 'حسابي', nav_admin: 'الإدارة',
    lang_switch: 'English', cart: 'الحقيبة', wishlist: 'المفضّلة', search: 'ابحثي…',
    demo_banner: 'وضع تجريبي: تُحفظ الطلبات والحسابات على جهازك فقط، ولا يتم أي دفع حقيقي.',
    currency: 'ج.م', price_from: 'من', add_to_cart: 'أضيفي إلى الحقيبة', added: 'أُضيفت إلى الحقيبة', choose_size: 'اختاري المقاس',
    size: 'المقاس', qty: 'الكمية', one_size: 'مقاس واحد', in_stock: 'متوفّرة', low_stock: 'تبقّى {n} فقط', out_of_stock: 'نفدت الكمية',
    notify_me: 'أبلغيني عند توفّرها', notify_ok: 'سنُعلمك عبر البريد الإلكتروني فور توفّر هذا المقاس.', email: 'البريد الإلكتروني',
    remove: 'إزالة', subtotal: 'المجموع الفرعي', discount: 'خصم الإطلالة الكاملة', shipping: 'الشحن', total: 'الإجمالي', free: 'مجاني',
    checkout: 'إتمام الطلب', continue_shopping: 'متابعة التسوّق', cart_empty: 'حقيبتك فارغة. اختاري قطعة من الاستوديو أو المتجر.',
    free_ship_left: 'أضيفي {n} ج.م لتحصلي على شحن مجاني', free_ship_ok: 'الشحن مجاني لهذا الطلب',
    bundle_hint: 'اشتري الإطلالة كاملة واحصلي على خصم {p}٪',
    // studio
    studio_title: 'استوديو مريم', studio_cart: 'حقيبتك', studio_why: 'لماذا تليق؟', looks: 'الإطلالات', mix: 'نسّقي بنفسك', ask: 'اسألي ود',
    mix_note: 'رُسم هذا التوب وهذه التنورة على وقفة مريم نفسها تمامًا، لذا يمكن الجمع بينهما. وكل قطعة جديدة تُرسم على هذه الوقفة ستُضاف هنا.',
    top: 'علوي', bottom: 'سفلي', undo: 'تراجع', redo: 'إعادة', frame_full: 'كاملة', frame_mid: 'نصفية', frame_portrait: 'بورتريه',
    motion: 'حركة', drawing: 'رسم', pick_for_me: 'اختاري لي', pieces: '{n} قطع', look_count: '{n} إطلالات',
    buy_look: 'اشتري الإطلالة كاملة', view_piece: 'عرض القطعة', styled_with: 'منسّقة مع', not_sold: 'للتنسيق فقط',
    cat_all: 'الكل', cat_uni: 'الجامعة', cat_out: 'الخروج', cat_winter: 'شتوي', cat_classic: 'كلاسيكي', cat_summer: 'صيفي',
    g_hijab: 'الحجاب والقبعة', g_top: 'علوي', g_bottom: 'سفلي', g_full: 'قطعة واحدة', g_acc: 'إكسسوارات',
    // runway
    runway_title: 'جرّبي الإطلالة.', runway_sub: 'عشر إطلالات متكاملة من الرأس إلى القدم. اسحبي أو انتظري، واضغطي على مريم في المقدّمة لفتح الإطلالة في الاستوديو.',
    in_this_look: 'في هذه الإطلالة', open_in_studio: 'افتحيها في الاستوديو', prev: 'السابقة', next: 'التالية', autoplay: 'تشغيل تلقائي',
    // shop
    shop_title: 'المتجر', shop_sub: 'كل قطعة من الإطلالات العشر تُباع منفردة.', all_products: 'كل القطع', sort: 'الترتيب',
    price: 'السعر', sort_new: 'الأحدث', sort_low: 'السعر: من الأقل', sort_high: 'السعر: من الأعلى', results: '{n} قطعة', no_results: 'لا توجد قطع بهذه المواصفات.',
    // product
    in_looks: 'تظهر في إطلالة', size_help: 'لستِ متأكدة من مقاسك؟', size_advisor: 'مساعد المقاس', size_chart: 'جدول المقاسات',
    color: 'اللون', description: 'الوصف', delivery_returns: 'الشحن والاستبدال', delivery_text: 'يستغرق الشحن من ٢ إلى ٧ أيام حسب المحافظة، ويمكن الاستبدال خلال ١٤ يومًا إذا كانت القطعة بحالتها الأصلية.',
    complete_look: 'أكملي الإطلالة', fit_label_oversized: 'قصّة واسعة (أوفرسايز)', fit_label_relaxed: 'قصّة مريحة', fit_label_fitted: 'قصّة محدّدة للجسم',
    fit_label_skirt: 'خصر مطّاطي', fit_label_pants: 'قصّة واسعة', fit_label_onesize: 'مقاس واحد',
    sample_note: 'الأسعار والمخزون تجريبية حتى إطلاق المجموعة.',
    // size advisor
    sa_title: 'مساعد المقاس', sa_intro: 'تختلف المقاسات من قصّة إلى أخرى. أدخلي طولك ووزنك، وإن كانت لديكِ مقاسات بشريط القياس فستكون النتيجة أدق.',
    height: 'الطول (سم)', weight: 'الوزن (كجم)', bust: 'الصدر (سم)', waist: 'الخصر (سم)', hips: 'الأرداف (سم)', optional: 'اختياري',
    shape: 'شكل الجسم', shape_balanced: 'متناسق', shape_pear: 'الأرداف أعرض', shape_top: 'الصدر أعرض', shape_straight: 'مستقيم',
    pref: 'تفضّلين الملابس', pref_snug: 'محدّدة', pref_regular: 'عادية', pref_loose: 'واسعة', usual: 'مقاسك المعتاد', usual_none: 'لا أعرف',
    sa_go: 'اقترحي مقاسي', sa_result: 'مقاسك المقترح', sa_confidence: 'درجة الثقة', sa_use: 'اختاري هذا المقاس', sa_save: 'احفظي بياناتي للمرة القادمة',
    sa_est: 'تقدير مقاساتك: الصدر {b} · الخصر {w} · الأرداف {h} سم',
    r_onesize: 'هذه القطعة بمقاس واحد يناسب معظم المقاسات.', r_by_bust: 'القصّة محدّدة، لذا اعتمدنا على مقاس الصدر.', r_oversized: 'القصّة واسعة، لذا يمكنك ارتداء مقاسك أو أصغر منه.',
    r_by_bust_hips: 'يجب أن يُغلق المعطف أو الفستان عند الصدر والأرداف، لذا اعتمدنا على الأكبر بينهما.', r_by_waist: 'تُقاس التنورة بالخصر مع مراعاة الأرداف.',
    r_by_waist_hips: 'يُقاس البنطال بالخصر والأرداف.', r_usual: 'أخذنا مقاسك المعتاد ({v}) في الحسبان.', r_pref_loose: 'زدنا المقاس قليلًا لأنكِ تفضّلين الواسع.', r_pref_snug: 'قلّلنا المقاس قليلًا لأنكِ تفضّلين المحدّد.',
    n_between: 'أنتِ بين مقاسين: إن كنتِ تفضّلين الأوسع فاختاري {v}.', n_skirt_long: 'طول التنورة نحو ٩٨ سم، وقد تحتاج إلى تقصير بسيط.', n_skirt_short: 'بالنسبة إلى طولك، ستأتي التنورة أعلى الكاحل قليلًا.',
    n_dress_long: 'الفستان طويل، وقد يحتاج إلى تقصير.', n_dress_short: 'بالنسبة إلى طولك، سيأتي الفستان أعلى الكاحل.', n_pants_short: 'قد يكون البنطال قصيرًا قليلًا بالنسبة إلى طولك.',
    n_estimated: 'هذه تقديرات مبنية على الطول والوزن، وإدخال المقاسات بشريط القياس يجعل النتيجة أدق.', n_above_range: 'مقاساتك أكبر من جدولنا، تواصلي معنا لنجد لكِ حلًّا.', n_below_range: 'مقاساتك أصغر من جدولنا، وسيكون مقاس S واسعًا قليلًا.',
    // checkout
    checkout_title: 'إتمام الطلب', your_info: 'بياناتك', full_name: 'الاسم الكامل', phone: 'رقم الهاتف المحمول', address: 'العنوان (الشارع ورقم المبنى)',
    area: 'الحي', city: 'المدينة', zone: 'المحافظة / منطقة الشحن', notes: 'ملاحظات لمندوب التوصيل', payment: 'طريقة الدفع',
    pay_cod: 'الدفع نقدًا عند الاستلام', pay_card: 'بطاقة إلكترونية (Paymob)', place_order: 'تأكيد الطلب', placing: 'جارٍ تسجيل طلبك…',
    login_hint: 'لديكِ حساب؟ سجّلي الدخول لمتابعة طلباتك.', guest_ok: 'يمكنكِ الطلب دون إنشاء حساب.',
    order_ok_title: 'تم تسجيل طلبك ✦', order_ok_text: 'رقم طلبك {n}. احتفظي به مع رقم هاتفك لمتابعة الطلب.', track_this: 'تتبّعي الطلب',
    pay_now: 'ادفعي الآن', demo_pay_title: 'دفع تجريبي', demo_pay_text: 'هذا وضع تجريبي، ولن يُخصم أي مبلغ من بطاقة حقيقية. اختاري النتيجة:', demo_pay_ok: 'دفع ناجح', demo_pay_fail: 'دفع فاشل',
    err_required: 'أكملي البيانات المطلوبة', err_phone: 'يجب أن يتكوّن رقم الهاتف من ١١ رقمًا', err_stock: 'نفدت إحدى القطع قبل إتمام طلبك: {x}', err_generic: 'حدثت مشكلة، حاولي مرة أخرى.',
    // tracking
    track_title: 'تتبّعي طلبك', track_sub: 'أدخلي رقم الطلب ورقم الهاتف الذي طلبتِ به.', order_number: 'رقم الطلب', track_go: 'تتبّع',
    track_none: 'لم نعثر على طلب بهذه البيانات. تأكّدي من الرقمين.', courier: 'شركة الشحن', tracking_no: 'رقم الشحنة', expected: 'التوصيل خلال {d} أيام',
    st_pending_payment: 'بانتظار الدفع', st_confirmed: 'تم التأكيد', st_preparing: 'قيد التجهيز', st_shipped: 'سُلّم لشركة الشحن', st_out_for_delivery: 'مع مندوب التوصيل', st_delivered: 'تم التسليم',
    st_cancelled: 'أُلغي', st_returned: 'أُعيد', pay_paid: 'مدفوع', pay_unpaid: 'غير مدفوع بعد', pay_failed: 'فشل الدفع',
    agent_title: 'المساعدة في الطلبات', agent_hint: 'اسألي ود عن طلبك أو مقاسك أو تنسيق إطلالتك.',
    // account
    login: 'تسجيل الدخول', signup: 'إنشاء حساب', logout: 'تسجيل الخروج', password: 'كلمة المرور', have_account: 'لديّ حساب', no_account: 'ليس لديّ حساب',
    welcome: 'أهلًا بكِ يا {n}', my_orders: 'طلباتي', no_orders: 'لا توجد طلبات بعد.', saved_size: 'بيانات المقاس', my_wishlist: 'المفضّلة',
    fit_q: 'هل كان المقاس مناسبًا؟', fit_small: 'صغير', fit_right: 'مناسب', fit_large: 'كبير', fit_thanks: 'شكرًا لكِ! هذا يساعدنا على تحسين مساعد المقاس.',
    auth_err: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.', auth_check_email: 'أرسلنا إليكِ رسالة تأكيد على بريدك الإلكتروني، افتحيها ثم سجّلي الدخول.', auth_unconfirmed: 'لم يُؤكَّد بريدك الإلكتروني بعد. افتحي رسالة التأكيد التي أرسلناها إليكِ ثم سجّلي الدخول.', demo_admin: 'حساب الإدارة التجريبي: {e} / {p}',
    coupon: 'رمز الخصم', coupon_ph: 'مثلًا WELCOME10', coupon_apply: 'تطبيق', coupon_remove: 'إزالة الرمز', coupon_ok: 'تم تطبيق الرمز {c} ✓', coupon_line: 'رمز {c}', coupon_free_ship: 'شحن مجاني بالرمز',
    COUPON_INVALID: 'هذا الرمز غير صحيح', COUPON_EXPIRED: 'انتهت صلاحية هذا الرمز', COUPON_USED_UP: 'نفدت مرات استخدام هذا الرمز', COUPON_ALREADY_USED: 'استُخدم هذا الرمز من قبل بهذا الرقم', COUPON_MIN: 'هذا الرمز صالح للطلبات من {n} ج.م فأكثر', COUPON_CODE_FORMAT: 'يتكوّن الرمز من حروف إنجليزية وأرقام، من ٣ إلى ٢٤ خانة', COUPON_VALUE: 'يجب أن تكون النسبة بين ١ و٩٠',
    wa_opt: 'أرسلوا إليّ تحديثات الطلب عبر واتساب', coupons: 'رموز الخصم', whatsapp: 'رسائل واتساب', wa_send: 'أرسليها عبر واتساب', wa_preview: 'الرسالة التي ستصل إلى العميلة',
    kind_percent: 'نسبة ٪', kind_fixed: 'مبلغ ثابت', kind_free_shipping: 'شحن مجاني', value: 'القيمة', min_order: 'الحد الأدنى للطلب', max_uses: 'الحد الأقصى للاستخدام', uses: 'مرات الاستخدام', once_phone: 'مرة واحدة لكل رقم', active: 'مفعّل', starts: 'يبدأ', ends: 'ينتهي', add_coupon: 'رمز جديد / تعديل', kind: 'النوع',
    n_sent: 'أُرسلت', n_failed: 'فشلت', n_skipped: 'تم تخطّيها', n_demo: 'تجريبية، لا تُرسل', wa_demo_note: 'في الوضع التجريبي لا تُرسل الرسائل، لكن يمكنك إرسالها بنفسك من الزر. وعند ربط WhatsApp Cloud API ستُرسل تلقائيًا.',
    products_tab: 'القطع', add_product: 'قطعة جديدة', edit: 'تعديل', del: 'حذف', sure: 'هل أنتِ متأكدة؟ اضغطي مرة أخرى', name_ar: 'الاسم بالعربية', name_en: 'الاسم بالإنجليزية',
    desc_ar: 'الوصف بالعربية', desc_en: 'الوصف بالإنجليزية', color_ar: 'اللون بالعربية', color_en: 'اللون بالإنجليزية', category: 'القسم', fit: 'القصّة', image: 'الصورة',
    slug: 'اسم الرابط (بالإنجليزية مع شرطات)', sizes_stock: 'المقاسات والمخزون', visible: 'ظاهرة', hidden: 'مخفية', deleted_ok: 'تم الحذف', hidden_ok: 'سبق طلب هذه القطعة، لذا أُخفيت بدلًا من حذفها حفاظًا على سلامة سجل الطلبات.',
    img_err: 'يجب أن تكون الصورة بصيغة JPG أو PNG أو WebP وأصغر من ٨ ميغابايت', saved: 'تم الحفظ', cancel: 'إلغاء',
    PRODUCT_SLUG: 'يتكوّن اسم الرابط من حروف إنجليزية صغيرة وأرقام وشرطات (٣ أحرف على الأقل)', PRODUCT_SLUG_TAKEN: 'اسم الرابط هذا مستخدم بالفعل', PRODUCT_NAME: 'أدخلي الاسم بالعربية والإنجليزية',
    PRODUCT_PRICE: 'السعر غير صحيح', PRODUCT_CATEGORY: 'اختاري القسم', PRODUCT_COLOR: 'اختاري اللون', PRODUCT_SIZES: 'اختاري مقاسًا واحدًا على الأقل بمخزون صحيح', PRODUCT_IMAGE: 'رابط الصورة غير صحيح',
    pw_rule: 'يجب أن تتكوّن كلمة المرور من ٨ خانات على الأقل وتحتوي على حروف وأرقام', footer_privacy: 'الخصوصية والشروط', consent: 'قرأتُ ووافقتُ على', consent_link: 'سياسة الخصوصية والشروط', err_consent: 'يجب الموافقة على سياسة الخصوصية للمتابعة',
    security: 'الأمان', mfa_title: 'التحقق بخطوتين', mfa_on: 'مفعّل ✓', mfa_off: 'غير مفعّل', mfa_enable: 'تفعيل', mfa_disable: 'إيقاف',
    mfa_scan: 'امسحي الرمز بتطبيق Google Authenticator أو Microsoft Authenticator، ثم أدخلي الرقم الذي يظهر.', mfa_code: 'رمز التحقق (٦ أرقام)', mfa_verify: 'تأكيد', mfa_wrong: 'الرمز غير صحيح أو انتهت صلاحيته، جرّبي الرمز الجديد.',
    mfa_demo: 'يعمل التحقق بخطوتين عند ربط الموقع بـ Supabase.',
    auth_wait: 'أرسلنا إليكِ رسالة التأكيد بالفعل. افحصي بريدك (وصندوق الرسائل غير المرغوب فيها)، أو انتظري دقيقة ثم حاولي مرة أخرى.',
    login_to_order: 'سجّلي الدخول أو أنشئي حسابًا لإتمام طلبك، وستجدين طلباتك وحالتها في صفحة حسابي.',
    admin_code_title: 'تأكيد دخول الإدارة', admin_code_text: 'لحماية لوحة الإدارة، سنرسل رمز تحقق إلى بريدك {e}. أدخليه هنا لتفتح اللوحة لمدة ١٢ ساعة.',
    admin_code_send: 'أرسلي الرمز إلى بريدي', admin_code_resend: 'إعادة إرسال الرمز', admin_code_sent: 'أرسلنا الرمز إلى بريدك الإلكتروني',
    admin_code_note: 'عند فتح لوحة الإدارة يُرسل رمز تحقق إلى بريدك الإلكتروني، ويبقى الدخول صالحًا لمدة ١٢ ساعة.', mfa_admin_needed: 'يجب تفعيل التحقق بخطوتين على حساب الإدارة. فعّليه من حسابي ← الأمان، ثم سجّلي الخروج والدخول مرة أخرى.',
    delete_account: 'حذف حسابي', delete_account_note: 'سيُحذف حسابك وبيانات المقاس والمفضّلة. وتبقى الطلبات السابقة دون اسمك أو رقمك لأغراض المحاسبة.', deleted_account: 'تم حذف حسابك',
    RATE_LIMITED: 'محاولات كثيرة متتالية، انتظري قليلًا ثم حاولي مرة أخرى.', audit: 'سجل التعديلات', actor: 'المستخدم', when: 'الوقت', what: 'التعديل',
    // admin
    admin_title: 'لوحة الإدارة', orders: 'الطلبات', stock: 'المخزون', feedback: 'آراء العميلات في المقاس', all: 'الكل',
    set_status: 'تغيير الحالة', save: 'حفظ', note: 'ملاحظة', not_admin: 'هذه الصفحة مخصّصة للإدارة فقط.', customer: 'العميلة', items: 'القطع',
    // chat
    chat_hello: 'أهلًا بكِ، أنا مساعدة ود ✦ يمكنني تنسيق إطلالة لكِ، أو مساعدتك في اختيار المقاس، أو متابعة طلبك. أخبريني بما تحتاجين.',
    chat_ph: 'اكتبي سؤالك…', chat_s1: 'إطلالة للجامعة في الشتاء', chat_s2: 'ما مقاسي في المعطف الفحمي؟', chat_s3: 'أين طلبي؟', chat_s4: 'حجاب يناسب الدنيم',
    chat_live: 'متّصلة', chat_offline: 'ردود جاهزة',
    footer_help: 'المساعدة', footer_shipping: 'الشحن والاستبدال', footer_contact: 'تواصلي معنا', rights: 'جميع الحقوق محفوظة',
  },
  en: {
    brand_tag: 'Simple style. Clear character.',
    nav_studio: 'Studio', nav_shop: 'Shop', nav_looks: 'Looks', nav_track: 'Track order', nav_account: 'Account', nav_admin: 'Admin',
    lang_switch: 'العربية', cart: 'Bag', wishlist: 'Wishlist', search: 'Search…',
    demo_banner: 'Demo mode: orders and accounts stay in this browser, and no real payment is taken.',
    currency: 'EGP', price_from: 'from', add_to_cart: 'Add to bag', added: 'Added to bag', choose_size: 'Choose a size',
    size: 'Size', qty: 'Qty', one_size: 'One size', in_stock: 'In stock', low_stock: 'Only {n} left', out_of_stock: 'Sold out',
    notify_me: 'Tell me when it is back', notify_ok: 'We will email you when this size is back.', email: 'Email',
    remove: 'Remove', subtotal: 'Subtotal', discount: 'Full-look discount', shipping: 'Shipping', total: 'Total', free: 'Free',
    checkout: 'Checkout', continue_shopping: 'Keep shopping', cart_empty: 'Your bag is empty. Pick a piece from the studio or the shop.',
    free_ship_left: '{n} EGP more for free shipping', free_ship_ok: 'Free shipping on this order',
    bundle_hint: 'Buy the whole look and save {p}%',
    studio_title: "Mariam's studio", studio_cart: 'Your bag', studio_why: 'Why it works', looks: 'Looks', mix: 'Mix & match', ask: 'Ask WD',
    mix_note: 'This top and skirt are drawn on exactly the same pose, so they combine. Every new piece drawn on this pose can join here.',
    top: 'Top', bottom: 'Bottom', undo: 'Undo', redo: 'Redo', frame_full: 'Full', frame_mid: 'Mid', frame_portrait: 'Portrait',
    motion: 'Motion', drawing: 'Drawing', pick_for_me: 'Surprise me', pieces: '{n} pieces', look_count: '{n} looks',
    buy_look: 'Buy the whole look', view_piece: 'View piece', styled_with: 'Styled with', not_sold: 'Styling only',
    cat_all: 'All', cat_uni: 'Campus', cat_out: 'Going out', cat_winter: 'Winter', cat_classic: 'Classic', cat_summer: 'Summer',
    g_hijab: 'Hijab & cap', g_top: 'Top', g_bottom: 'Bottom', g_full: 'One piece', g_acc: 'Accessories',
    runway_title: 'Try the look.', runway_sub: 'Ten looks, head to toe. Drag or wait, and tap Mariam at the front to open her in the studio.',
    in_this_look: 'In this look', open_in_studio: 'Open in the studio', prev: 'Previous', next: 'Next', autoplay: 'Autoplay',
    shop_title: 'Shop', shop_sub: 'Every piece from the ten looks, sold on its own.', all_products: 'All pieces', sort: 'Sort',
    price: 'Price', sort_new: 'Newest', sort_low: 'Price: low to high', sort_high: 'Price: high to low', results: '{n} pieces', no_results: 'No pieces match.',
    in_looks: 'Seen in', size_help: 'Not sure about your size?', size_advisor: 'Size advisor', size_chart: 'Size chart',
    color: 'Colour', description: 'Description', delivery_returns: 'Delivery & exchanges', delivery_text: 'Delivery in 2–7 days depending on the governorate. Exchanges within 14 days in original condition.',
    complete_look: 'Complete the look', fit_label_oversized: 'Oversized fit', fit_label_relaxed: 'Relaxed fit', fit_label_fitted: 'Close fit',
    fit_label_skirt: 'Elastic waist', fit_label_pants: 'Wide leg', fit_label_onesize: 'One size',
    sample_note: 'Prices and stock are samples until the collection launches.',
    sa_title: 'Size advisor', sa_intro: 'Sizes differ from style to style. Enter your height and weight; tape measurements make it more precise.',
    height: 'Height (cm)', weight: 'Weight (kg)', bust: 'Bust (cm)', waist: 'Waist (cm)', hips: 'Hips (cm)', optional: 'optional',
    shape: 'Body shape', shape_balanced: 'Balanced', shape_pear: 'Wider hips', shape_top: 'Wider bust', shape_straight: 'Straight',
    pref: 'You like clothes', pref_snug: 'Close', pref_regular: 'Regular', pref_loose: 'Loose', usual: 'Your usual size', usual_none: "I don't know",
    sa_go: 'Find my size', sa_result: 'Your size', sa_confidence: 'Confidence', sa_use: 'Use this size', sa_save: 'Save my details for next time',
    sa_est: 'Estimated: bust {b} · waist {w} · hips {h} cm',
    r_onesize: 'This piece is one size and fits most.', r_by_bust: 'A close fit, so we sized by the bust.', r_oversized: 'Oversized cut, so your size or one down works.',
    r_by_bust_hips: 'A coat or dress must close over bust and hips, so we used the larger.', r_by_waist: 'Skirts are sized by the waist, allowing for the hips.',
    r_by_waist_hips: 'Trousers are sized by waist and hips.', r_usual: 'We also considered your usual size ({v}).', r_pref_loose: 'Sized up a little because you like it loose.', r_pref_snug: 'Sized down a little because you like it close.',
    n_between: "You're between sizes: take {v} if you prefer it roomier.", n_skirt_long: 'The skirt is about 98 cm long and may need a small hem.', n_skirt_short: 'On your height it will sit a little above the ankle.',
    n_dress_long: 'The dress is long and may need hemming.', n_dress_short: 'On your height the dress will sit above the ankle.', n_pants_short: 'The trousers may be a little short for your height.',
    n_estimated: 'These are estimates from height and weight. Tape measurements make it more accurate.', n_above_range: 'Your measurements are above our chart, message us and we will help.', n_below_range: 'Your measurements are below our chart; S will feel roomy.',
    checkout_title: 'Checkout', your_info: 'Your details', full_name: 'Full name', phone: 'Mobile number', address: 'Address (street and building)',
    area: 'Area', city: 'City', zone: 'Governorate / shipping zone', notes: 'Notes for the courier', payment: 'Payment',
    pay_cod: 'Cash on delivery', pay_card: 'Card online (Paymob)', place_order: 'Place order', placing: 'Placing your order…',
    login_hint: 'Have an account? Sign in to follow your orders.', guest_ok: 'You can order without an account.',
    order_ok_title: 'Order placed ✦', order_ok_text: 'Your order number is {n}. Keep it with your phone number to track the order.', track_this: 'Track this order',
    pay_now: 'Pay now', demo_pay_title: 'Demo payment', demo_pay_text: 'This is demo mode, no real card is charged. Choose the outcome:', demo_pay_ok: 'Payment succeeds', demo_pay_fail: 'Payment fails',
    err_required: 'Please fill in the required fields', err_phone: 'Mobile number must be 11 digits', err_stock: 'A piece sold out before you ordered: {x}', err_generic: 'Something went wrong, please try again.',
    track_title: 'Track your order', track_sub: 'Enter your order number and the mobile number you ordered with.', order_number: 'Order number', track_go: 'Track',
    track_none: "We couldn't find an order with these details. Check both numbers.", courier: 'Courier', tracking_no: 'Tracking number', expected: 'Delivery within {d} days',
    st_pending_payment: 'Awaiting payment', st_confirmed: 'Confirmed', st_preparing: 'Preparing', st_shipped: 'With the courier', st_out_for_delivery: 'Out for delivery', st_delivered: 'Delivered',
    st_cancelled: 'Cancelled', st_returned: 'Returned', pay_paid: 'Paid', pay_unpaid: 'Not paid yet', pay_failed: 'Payment failed',
    agent_title: 'Order help', agent_hint: 'Ask WD about your order, your size or styling.',
    login: 'Sign in', signup: 'Create account', logout: 'Sign out', password: 'Password', have_account: 'I have an account', no_account: "I don't have an account",
    welcome: 'Hello {n}', my_orders: 'My orders', no_orders: 'No orders yet.', saved_size: 'Size details', my_wishlist: 'Wishlist',
    fit_q: 'Did it fit?', fit_small: 'Small', fit_right: 'Right', fit_large: 'Large', fit_thanks: 'Thanks! This tunes the size advisor.',
    auth_err: 'Wrong email or password.', auth_check_email: 'We sent a confirmation email; open it, then sign in.', auth_unconfirmed: 'Your email is not confirmed yet. Open the confirmation email we sent, then sign in.', demo_admin: 'Demo admin account: {e} / {p}',
    coupon: 'Discount code', coupon_ph: 'e.g. WELCOME10', coupon_apply: 'Apply', coupon_remove: 'Remove code', coupon_ok: 'Code {c} applied ✓', coupon_line: 'Code {c}', coupon_free_ship: 'Free shipping with code',
    COUPON_INVALID: 'This code is not valid', COUPON_EXPIRED: 'This code has expired', COUPON_USED_UP: 'This code has run out', COUPON_ALREADY_USED: 'This number already used this code', COUPON_MIN: 'This code is for orders from {n} EGP', COUPON_CODE_FORMAT: 'Use 3–24 letters and digits', COUPON_VALUE: 'Percent must be 1–90',
    wa_opt: 'Send me order updates on WhatsApp', coupons: 'Discount codes', whatsapp: 'WhatsApp messages', wa_send: 'Send on WhatsApp', wa_preview: 'Message the customer will get',
    kind_percent: 'Percent', kind_fixed: 'Fixed amount', kind_free_shipping: 'Free shipping', value: 'Value', min_order: 'Min. order', max_uses: 'Max uses', uses: 'Used', once_phone: 'Once per number', active: 'Active', starts: 'Starts', ends: 'Ends', add_coupon: 'New / edit code', kind: 'Type',
    n_sent: 'Sent', n_failed: 'Failed', n_skipped: 'Skipped', n_demo: 'Demo, not sent', wa_demo_note: 'In demo mode messages are not sent, but you can send each one yourself with the button. Once WhatsApp Cloud API is connected they go out automatically.',
    products_tab: 'Pieces', add_product: 'New piece', edit: 'Edit', del: 'Delete', sure: 'Sure? Click again', name_ar: 'Arabic name', name_en: 'English name',
    desc_ar: 'Arabic description', desc_en: 'English description', color_ar: 'Colour (Arabic)', color_en: 'Colour (English)', category: 'Category', fit: 'Fit', image: 'Image',
    slug: 'URL name (English, dashes)', sizes_stock: 'Sizes and stock', visible: 'Visible', hidden: 'Hidden', deleted_ok: 'Deleted', hidden_ok: 'This piece was ordered before, so it was hidden instead of deleted to keep order history intact.',
    img_err: 'Image must be JPG, PNG or WebP and under 8 MB', saved: 'Saved', cancel: 'Cancel',
    PRODUCT_SLUG: 'URL name: lowercase letters, digits and dashes (3+ characters)', PRODUCT_SLUG_TAKEN: 'This URL name is taken', PRODUCT_NAME: 'Enter the Arabic and English names',
    PRODUCT_PRICE: 'Invalid price', PRODUCT_CATEGORY: 'Choose a category', PRODUCT_COLOR: 'Choose a colour', PRODUCT_SIZES: 'Pick at least one size with valid stock', PRODUCT_IMAGE: 'Invalid image link',
    pw_rule: 'Password needs 8+ characters with letters and digits', footer_privacy: 'Privacy & terms', consent: 'I have read and agree to the', consent_link: 'privacy policy and terms', err_consent: 'Please accept the privacy policy to continue',
    security: 'Security', mfa_title: 'Two-step sign-in', mfa_on: 'On ✓', mfa_off: 'Off', mfa_enable: 'Turn on', mfa_disable: 'Turn off',
    mfa_scan: 'Scan the code with Google Authenticator or Microsoft Authenticator and enter the number it shows.', mfa_code: 'Verification code (6 digits)', mfa_verify: 'Verify', mfa_wrong: 'Wrong or expired code, try the new one.',
    mfa_demo: 'Two-step sign-in works once the site is connected to Supabase.', mfa_admin_needed: 'Staff accounts need two-step sign-in. Turn it on in Account → Security, then sign out and in again.',
    auth_wait: 'We already sent you the confirmation email. Check your inbox (and spam), or wait a minute and try again.',
    login_to_order: 'Sign in or create an account to place your order. You will find your orders and their status in My account.',
    admin_code_title: 'Confirm admin sign-in', admin_code_text: 'To protect the admin panel we will email a verification code to {e}. Enter it here to open the panel for 12 hours.',
    admin_code_send: 'Email me the code', admin_code_resend: 'Resend code', admin_code_sent: 'We emailed you the code',
    admin_code_note: 'When you open the admin panel a verification code is emailed to you; access then lasts 12 hours.',
    delete_account: 'Delete my account', delete_account_note: 'Your account, size details and wishlist are deleted. Past orders stay without your name or number for accounting.', deleted_account: 'Your account was deleted',
    RATE_LIMITED: 'Too many attempts in a row. Please wait a little and try again.', audit: 'Activity log', actor: 'Who', when: 'When', what: 'What changed',
    admin_title: 'Admin', orders: 'Orders', stock: 'Stock', feedback: 'Fit feedback', all: 'All',
    set_status: 'Change status', save: 'Save', note: 'Note', not_admin: 'This page is for staff only.', customer: 'Customer', items: 'Items',
    chat_hello: "Hi, I'm WD's assistant ✦ I can style a look, help with your size, or check your order. What do you need?",
    chat_ph: 'Type your question…', chat_s1: 'A campus look for winter', chat_s2: 'What size in the charcoal coat?', chat_s3: 'Where is my order?', chat_s4: 'A hijab for the denim dress',
    chat_live: 'Live', chat_offline: 'Offline replies',
    footer_help: 'Help', footer_shipping: 'Delivery & exchanges', footer_contact: 'Contact us', rights: 'All rights reserved',
  },
};

let lang = 'ar';
try { lang = localStorage.getItem('wd-lang') || 'ar'; } catch (_) {}
const listeners = new Set();

export const getLang = () => lang;
export const isAr = () => lang === 'ar';
export function t(key, params) {
  let s = dict[lang][key] ?? dict.ar[key] ?? key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, v);
  return s;
}
// pick the right side of a {ar, en} object or an _ar/_en row
export const L = (o, field) => (field ? (o[`${field}_${lang}`] ?? o[`${field}_ar`]) : (o?.[lang] ?? o?.ar ?? ''));
export function setLang(next) {
  lang = next;
  try { localStorage.setItem('wd-lang', lang); } catch (_) {}
  applyDir();
  listeners.forEach((f) => f(lang));
}
export function applyDir() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}
export const onLang = (f) => listeners.add(f);
export const money = (n) => `${Number(n).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-EG', { maximumFractionDigits: 2 })} ${t('currency')}`;
export const sizeLabel = (s) => (s === 'OS' ? t('one_size') : s);
