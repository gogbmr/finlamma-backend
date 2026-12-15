// watchlist-update (owner-approved, 14 Dec 2026): expands the original 12
// large caps (scripts/seed-instruments.ts) to the rest of the NIFTY 50
// constituents (fetched live, verified individually against a Yahoo .NS
// quote - see docs/STATUS.md), so a 20-item watchlist has enough real
// instruments to actually fill. TMPV (formerly TATAMOTORS, renamed on NSE
// in the 2025 Tata Motors demerger) is deliberately NOT listed here - it
// already exists as the renamed original row (see seed-instruments.ts) -
// listing it again here would be a redundant second definition of the same
// symbol, not a new instrument. TMCV (the demerger's separate commercial-
// vehicles spin-off) is deliberately not added at all (founder decision).
//
// Idempotent by symbol - never overwrites an existing row's fields on
// conflict, same reasoning as seed-instruments.ts: once staff edit a
// stock's about/tip/tags in the admin editor, this script running again
// must not silently reset it. `about`/`tip` copy here is best-effort
// en/hi/hx, written during development - like seed-instruments.ts's own
// copy, it needs a native-speaker review before launch (docs/ROADMAP.md's
// pre-launch checklist, extended to cover this file too). Facts are
// written to stay true over time where possible (e.g. "one of India's
// largest X" rather than a specific rank that could change).
// `mcap`/`pe` are deliberately left null, same as seed-instruments.ts -
// admin-curated figures, not something to guess at seed time.
import "../envConfig";
import { db } from "../src/db/client";
import { instruments } from "../src/db/schema";

type SeedInstrument = {
  symbol: string;
  name: string;
  sector: string;
  about: { en: string; hi: string; hx: string };
  tip: { en: string; hi: string; hx: string };
  tags: string[];
};

const INSTRUMENTS: SeedInstrument[] = [
  {
    symbol: "AXISBANK",
    name: "Axis Bank Ltd",
    sector: "Banking",
    about: {
      en: "One of India's largest private-sector banks - offers savings/current accounts, loans, credit cards and insurance products to individuals and businesses.",
      hi: "भारत के सबसे बड़े निजी क्षेत्र के बैंकों में से एक - जो व्यक्तियों और व्यवसायों को बचत/चालू खाते, कर्ज, क्रेडिट कार्ड और बीमा उत्पाद देता है।",
      hx: "India ke sabse bade private-sector banks mein se ek - jo logon aur businesses ko savings/current accounts, loans, credit cards aur insurance products deta hai.",
    },
    tip: {
      en: "Banks are one of the most heavily regulated businesses in the country - the RBI sets rules on how much they can lend and how much cash reserve they must keep.",
      hi: "बैंक देश के सबसे अधिक नियंत्रित कारोबारों में से एक हैं - RBI यह तय करता है कि वे कितना कर्ज दे सकते हैं और कितना नकद भंडार रखना ज़रूरी है।",
      hx: "Banks desh ke sabse zyada regulated businesses mein se ek hain - RBI yeh decide karta hai ki woh kitna loan de sakte hain aur kitna cash reserve rakhna zaroori hai.",
    },
    tags: ["NIFTY 50", "Large cap", "Banking"],
  },
  {
    symbol: "KOTAKBANK",
    name: "Kotak Mahindra Bank Ltd",
    sector: "Banking",
    about: {
      en: "A private-sector bank offering savings/current accounts, loans, credit cards and wealth-management services, built up through a mix of organic growth and mergers.",
      hi: "एक निजी क्षेत्र का बैंक जो बचत/चालू खाते, कर्ज, क्रेडिट कार्ड और वेल्थ-मैनेजमेंट सेवाएं देता है, जो ऑर्गैनिक ग्रोथ और विलय दोनों के ज़रिए बना है।",
      hx: "Ek private-sector bank jo savings/current accounts, loans, credit cards aur wealth-management services deta hai, jo organic growth aur mergers dono ke zariye bana hai.",
    },
    tip: {
      en: "A bank's 'net interest margin' - the gap between what it earns on loans and pays on deposits - is one of the simplest ways to judge how profitable its core lending business is.",
      hi: "किसी बैंक का 'नेट इंटरेस्ट मार्जिन' - यानी वह कर्ज पर जो कमाता है और जमा पर जो चुकाता है, उसका अंतर - उसके मुख्य कर्ज़ कारोबार का मुनाफ़ा समझने का एक आसान तरीका है।",
      hx: "Kisi bank ka 'net interest margin' - yaani woh loans par jo kamaata hai aur deposits par jo chukaata hai, uska antar - uske core lending business ka profit samajhne ka ek aasaan tareeka hai.",
    },
    tags: ["NIFTY 50", "Large cap", "Banking"],
  },
  {
    symbol: "M&M",
    name: "Mahindra & Mahindra Ltd",
    sector: "Automobile",
    about: {
      en: "Makes SUVs, tractors and commercial vehicles in India - one of the country's largest tractor makers alongside its passenger-vehicle business.",
      hi: "भारत में SUV, ट्रैक्टर और कमर्शियल वाहन बनाती है - अपने पैसेंजर-व्हीकल कारोबार के साथ-साथ देश की सबसे बड़ी ट्रैक्टर निर्माता कंपनियों में से एक।",
      hx: "India mein SUVs, tractors aur commercial vehicles banaati hai - apne passenger-vehicle business ke saath-saath desh ki sabse badi tractor makers mein se ek.",
    },
    tip: {
      en: "A tractor maker's sales are closely tied to how good the monsoon is - a weak monsoon year often means fewer tractors sold, since most buyers are farmers.",
      hi: "ट्रैक्टर बनाने वाली कंपनी की बिक्री मानसून कैसा रहा, इससे काफ़ी जुड़ी होती है - कमज़ोर मानसून वाले साल में अक्सर कम ट्रैक्टर बिकते हैं, क्योंकि ज़्यादातर खरीदार किसान होते हैं।",
      hx: "Tractor banaane waali company ki sales monsoon kaisa raha, isse kaafi judi hoti hai - kamzor monsoon waale saal mein aksar kam tractors bikte hain, kyunki zyaadatar khareedar kisaan hote hain.",
    },
    tags: ["NIFTY 50", "Large cap", "Automobile"],
  },
  {
    symbol: "BAJFINANCE",
    name: "Bajaj Finance Ltd",
    sector: "NBFC",
    about: {
      en: "A large non-banking lender (NBFC) - gives consumer loans, personal loans and EMI financing for purchases like phones and appliances, without being a full bank.",
      hi: "एक बड़ी नॉन-बैंकिंग लेंडिंग कंपनी (NBFC) - उपभोक्ता कर्ज़, पर्सनल लोन और फ़ोन व अप्लायंस जैसी खरीद के लिए EMI फाइनेंसिंग देती है, बिना पूरा बैंक हुए।",
      hx: "Ek badi non-banking lending company (NBFC) - consumer loans, personal loans aur phones/appliances jaisi purchases ke liye EMI financing deti hai, bina pura bank hue.",
    },
    tip: {
      en: "An NBFC borrows money (often from banks) and lends it onward at a higher rate - so its own cost of borrowing matters a lot to how profitable it stays.",
      hi: "एक NBFC पैसा उधार लेती है (अक्सर बैंकों से) और उसे ऊंची दर पर आगे कर्ज़ के रूप में देती है - इसलिए उसका अपना उधार लेने का खर्च उसके मुनाफ़े के लिए बहुत मायने रखता है।",
      hx: "Ek NBFC paisa udhaar leti hai (aksar banks se) aur use oonchi rate par aage loan ke roop mein deti hai - isliye uska apna borrowing cost uske profit ke liye bahut matter karta hai.",
    },
    tags: ["NIFTY 50", "Large cap", "NBFC"],
  },
  {
    symbol: "ETERNAL",
    name: "Eternal Ltd",
    sector: "Consumer Internet",
    about: {
      en: "Runs India's food-delivery and quick-commerce apps, connecting restaurants and local stores with customers who order online.",
      hi: "भारत के फ़ूड-डिलीवरी और क्विक-कॉमर्स ऐप्स चलाती है, जो रेस्टोरेंट और लोकल दुकानों को ऑनलाइन ऑर्डर करने वाले ग्राहकों से जोड़ती है।",
      hx: "India ke food-delivery aur quick-commerce apps chalaati hai, jo restaurants aur local shops ko online order karne waale customers se jodti hai.",
    },
    tip: {
      en: "A food-delivery or quick-commerce business can grow sales fast but spends heavily on delivery riders and discounts to do it - profit often matters more to investors here than revenue growth alone.",
      hi: "फ़ूड-डिलीवरी या क्विक-कॉमर्स कारोबार बिक्री तो तेज़ी से बढ़ा सकता है, पर इसके लिए डिलीवरी राइडर्स और डिस्काउंट पर भारी खर्च करता है - यहां निवेशकों के लिए अक्सर अकेले रेवेन्यू ग्रोथ से ज़्यादा मुनाफ़ा मायने रखता है।",
      hx: "Food-delivery ya quick-commerce business sales toh tezi se badha sakta hai, par iske liye delivery riders aur discounts par bhaari kharch karta hai - yahaan investors ke liye aksar akele revenue growth se zyaada profit matter karta hai.",
    },
    tags: ["NIFTY 50", "Large cap", "Consumer Internet"],
  },
  {
    symbol: "TATASTEEL",
    name: "Tata Steel Ltd",
    sector: "Metal",
    about: {
      en: "One of India's largest steelmakers, with operations in India and Europe - supplies steel for construction, cars and appliances.",
      hi: "भारत की सबसे बड़ी स्टील कंपनियों में से एक, जिसका कारोबार भारत और यूरोप दोनों में है - निर्माण, कार और अप्लायंस के लिए स्टील सप्लाई करती है।",
      hx: "India ki sabse badi steel companies mein se ek, jiska business India aur Europe dono mein hai - construction, cars aur appliances ke liye steel supply karti hai.",
    },
    tip: {
      en: "Steel is a 'commodity' - its price is set globally by supply and demand, so a steelmaker's profit can swing a lot even if it sells the exact same amount of steel.",
      hi: "स्टील एक 'कमोडिटी' है - इसकी कीमत दुनिया भर में मांग और आपूर्ति से तय होती है, इसलिए स्टील कंपनी का मुनाफ़ा काफ़ी बदल सकता है, भले ही वह उतनी ही मात्रा में स्टील बेचे।",
      hx: "Steel ek 'commodity' hai - iski price duniya bhar mein demand aur supply se decide hoti hai, isliye steel company ka profit kaafi badal sakta hai, bhale hi woh utni hi matra mein steel beche.",
    },
    tags: ["NIFTY 50", "Large cap", "Metal"],
  },
  {
    symbol: "TITAN",
    name: "Titan Company Ltd",
    sector: "Consumer Durables",
    about: {
      en: "Makes watches, jewellery (under the Tanishq brand) and eyewear - one of India's best-known names in branded jewellery retail.",
      hi: "घड़ियां, ज्वेलरी (तनिष्क ब्रांड के तहत) और आईवियर बनाती है - ब्रांडेड ज्वेलरी रिटेल में भारत के सबसे जाने-पहचाने नामों में से एक।",
      hx: "Watches, jewellery (Tanishq brand ke under) aur eyewear banaati hai - branded jewellery retail mein India ke sabse jaane-pehchaane naamon mein se ek.",
    },
    tip: {
      en: "A jewellery retailer's sales are closely tied to gold prices and the wedding/festival season - demand often jumps around Diwali and wedding months.",
      hi: "ज्वेलरी रिटेलर की बिक्री सोने की कीमतों और शादी/त्योहार के सीज़न से काफ़ी जुड़ी होती है - दिवाली और शादी के महीनों में मांग अक्सर बढ़ जाती है।",
      hx: "Jewellery retailer ki sales gold prices aur shaadi/tyohaar ke season se kaafi judi hoti hai - Diwali aur shaadi ke mahinon mein demand aksar badh jaati hai.",
    },
    tags: ["NIFTY 50", "Large cap", "Consumer Durables"],
  },
  {
    symbol: "SUNPHARMA",
    name: "Sun Pharmaceutical Industries Ltd",
    sector: "Pharmaceuticals",
    about: {
      en: "One of India's largest pharmaceutical companies - makes generic medicines and specialty drugs, sold both in India and overseas.",
      hi: "भारत की सबसे बड़ी दवा कंपनियों में से एक - जेनेरिक दवाइयाँ और विशेष दवाइयाँ बनाती है, जो भारत और विदेशों दोनों में बेची जाती हैं।",
      hx: "India ki sabse badi pharma companies mein se ek - generic medicines aur specialty drugs banaati hai, jo India aur videshon dono mein bikti hain.",
    },
    tip: {
      en: "Pharma companies' profits often depend on patents and regulatory approvals (like from the US FDA) - a single approval or rejection can move the stock a lot.",
      hi: "दवा कंपनियों का मुनाफ़ा अक्सर पेटेंट और नियामक मंज़ूरी (जैसे अमेरिकी FDA से) पर निर्भर करता है - एक मंज़ूरी या अस्वीकृति शेयर को काफ़ी हिला सकती है।",
      hx: "Pharma companies ka profit often patents aur regulatory approvals (jaise US FDA se) par depend karta hai - ek approval ya rejection stock ko kaafi hila sakta hai.",
    },
    tags: ["NIFTY 50", "Large cap", "Pharmaceuticals"],
  },
  {
    symbol: "MARUTI",
    name: "Maruti Suzuki India Ltd",
    sector: "Automobile",
    about: {
      en: "India's largest carmaker by volume, known for affordable, fuel-efficient hatchbacks and sedans - a joint venture with Japan's Suzuki.",
      hi: "भारतीय बाज़ार में सबसे ज़्यादा बिकने वाली कार कंपनी, किफ़ायती और ईंधन-बचत वाली हैचबैक व सेडान के लिए जानी जाती है - जापान की सुज़ुकी के साथ संयुक्त उद्यम।",
      hx: "India mein sabse zyada bikne waali car company, affordable aur fuel-efficient hatchbacks aur sedans ke liye jaani jaati hai - Japan ki Suzuki ke saath joint venture.",
    },
    tip: {
      en: "Car makers are 'cyclical' - their sales rise and fall a lot with the broader economy, since a car is a big, delay-able purchase for most families.",
      hi: "कार निर्माता 'साइक्लिकल' होते हैं - उनकी बिक्री समग्र अर्थव्यवस्था के साथ बहुत ऊपर-नीचे होती है, क्योंकि ज़्यादातर परिवारों के लिए कार एक बड़ी, टाली जा सकने वाली खरीद है।",
      hx: "Car makers 'cyclical' hote hain - unki sales overall economy ke saath bahut upar-neeche hoti hain, kyunki zyaadatar families ke liye car ek badi, taali ja sakne wali purchase hai.",
    },
    tags: ["NIFTY 50", "Large cap", "Automobile"],
  },
  {
    symbol: "NTPC",
    name: "NTPC Ltd",
    sector: "Power",
    about: {
      en: "India's largest power generation company, majority government-owned - runs thermal, hydro and increasingly solar/renewable power plants.",
      hi: "भारत की सबसे बड़ी बिजली उत्पादन कंपनी, जिसका अधिकांश हिस्सा सरकार के पास है - थर्मल, हाइड्रो और तेज़ी से बढ़ते सोलर/नवीकरणीय ऊर्जा प्लांट चलाती है।",
      hx: "India ki sabse badi power generation company, jiska zyadatar hissa government ke paas hai - thermal, hydro aur tezi se badhte solar/renewable power plants chalaati hai.",
    },
    tip: {
      en: "A power generator usually sells electricity under long-term contracts at pre-agreed rates - so its revenue tends to be steadier than a typical commodity business.",
      hi: "बिजली बनाने वाली कंपनी आमतौर पर पहले से तय दरों पर लंबी अवधि के अनुबंधों के तहत बिजली बेचती है - इसलिए इसका रेवेन्यू आमतौर पर एक सामान्य कमोडिटी कारोबार से ज़्यादा स्थिर रहता है।",
      hx: "Power banaane waali company aam taur par pehle se tay rates par long-term contracts ke tehat bijli bechti hai - isliye iska revenue ek aam commodity business se zyaada stable rehta hai.",
    },
    tags: ["NIFTY 50", "Large cap", "Power"],
  },
  {
    symbol: "ADANIPORTS",
    name: "Adani Ports and Special Economic Zone Ltd",
    sector: "Infrastructure",
    about: {
      en: "India's largest private port operator - runs ports and logistics infrastructure that handle a large share of the country's sea cargo.",
      hi: "भारत की सबसे बड़ी निजी पोर्ट ऑपरेटर कंपनी - पोर्ट और लॉजिस्टिक्स इंफ्रास्ट्रक्चर चलाती है, जो देश के समुद्री कार्गो का एक बड़ा हिस्सा संभालता है।",
      hx: "India ki sabse badi private port operator company - ports aur logistics infrastructure chalaati hai, jo desh ke sea cargo ka ek bada hissa handle karta hai.",
    },
    tip: {
      en: "A port operator's business is closely tied to overall trade volumes - when imports/exports slow down, so does cargo handled at its ports.",
      hi: "पोर्ट ऑपरेटर का कारोबार कुल व्यापार मात्रा से काफ़ी जुड़ा होता है - जब आयात/निर्यात धीमा होता है, तो उसके पोर्ट पर संभाला जाने वाला कार्गो भी कम हो जाता है।",
      hx: "Port operator ka business overall trade volumes se kaafi juda hota hai - jab imports/exports slow hote hain, toh uske ports par handle hone waala cargo bhi kam ho jaata hai.",
    },
    tags: ["NIFTY 50", "Large cap", "Infrastructure"],
  },
  {
    symbol: "SHRIRAMFIN",
    name: "Shriram Finance Ltd",
    sector: "NBFC",
    about: {
      en: "A non-banking lender (NBFC) focused on financing commercial vehicles, two-wheelers and small businesses, especially in smaller towns.",
      hi: "एक नॉन-बैंकिंग लेंडिंग कंपनी (NBFC) जो कमर्शियल वाहन, दोपहिया और छोटे व्यवसायों को फाइनेंस करने पर केंद्रित है, खासकर छोटे शहरों में।",
      hx: "Ek non-banking lending company (NBFC) jo commercial vehicles, two-wheelers aur small businesses ko finance karne par focused hai, khaaskar chhote shehron mein.",
    },
    tip: {
      en: "A lender focused on vehicle financing does well when vehicle sales are strong, but also carries the risk of borrowers missing EMI payments during a slowdown.",
      hi: "वाहन फाइनेंसिंग पर केंद्रित लेंडर तब अच्छा करता है जब वाहनों की बिक्री मज़बूत हो, लेकिन मंदी के दौरान उधार लेने वालों के EMI चूकने का जोख़िम भी रहता है।",
      hx: "Vehicle financing par focused lender tab accha karta hai jab vehicles ki sales strong ho, lekin slowdown ke dauraan borrowers ke EMI chookne ka risk bhi rehta hai.",
    },
    tags: ["NIFTY 50", "Large cap", "NBFC"],
  },
  {
    symbol: "BEL",
    name: "Bharat Electronics Ltd",
    sector: "Capital Goods",
    about: {
      en: "A government-owned defence electronics company - makes radars, communication systems and other equipment mainly for the Indian armed forces.",
      hi: "एक सरकारी रक्षा इलेक्ट्रॉनिक्स कंपनी - मुख्य रूप से भारतीय सशस्त्र बलों के लिए रडार, संचार प्रणाली और अन्य उपकरण बनाती है।",
      hx: "Ek government-owned defence electronics company - mainly Indian armed forces ke liye radars, communication systems aur other equipment banaati hai.",
    },
    tip: {
      en: "A defence-equipment maker's revenue depends heavily on government orders ('order book') - a single large defence contract can matter more than quarterly sales trends.",
      hi: "रक्षा उपकरण बनाने वाली कंपनी का रेवेन्यू काफ़ी हद तक सरकारी ऑर्डर ('ऑर्डर बुक') पर निर्भर करता है - एक बड़ा रक्षा अनुबंध तिमाही बिक्री के रुझान से ज़्यादा मायने रख सकता है।",
      hx: "Defence equipment banaane waali company ka revenue kaafi hadd tak government orders ('order book') par depend karta hai - ek bada defence contract quarterly sales trends se zyaada matter kar sakta hai.",
    },
    tags: ["NIFTY 50", "Large cap", "Capital Goods"],
  },
  {
    symbol: "HINDALCO",
    name: "Hindalco Industries Ltd",
    sector: "Metal",
    about: {
      en: "One of the world's largest aluminium producers - makes aluminium and copper, and owns Novelis, a major aluminium-rolling business overseas.",
      hi: "दुनिया की सबसे बड़ी एल्युमिनियम उत्पादक कंपनियों में से एक - एल्युमिनियम और तांबा बनाती है, और विदेश में एल्युमिनियम-रोलिंग की बड़ी कंपनी नोवेलिस की मालिक है।",
      hx: "Duniya ki sabse badi aluminium producer companies mein se ek - aluminium aur copper banaati hai, aur videsh mein aluminium-rolling ki badi company Novelis ki owner hai.",
    },
    tip: {
      en: "Like steel, aluminium and copper are 'commodities' priced globally - a metal company's profit moves a lot with international metal prices, not just its own sales.",
      hi: "स्टील की तरह, एल्युमिनियम और तांबा भी 'कमोडिटी' हैं जिनकी कीमत दुनिया भर में तय होती है - मेटल कंपनी का मुनाफ़ा अंतरराष्ट्रीय मेटल कीमतों के साथ काफ़ी बदलता है, सिर्फ़ अपनी बिक्री से नहीं।",
      hx: "Steel ki tarah, aluminium aur copper bhi 'commodities' hain jinki price duniya bhar mein decide hoti hai - metal company ka profit international metal prices ke saath kaafi badalta hai, sirf apni sales se nahi.",
    },
    tags: ["NIFTY 50", "Large cap", "Metal"],
  },
  {
    symbol: "ULTRACEMCO",
    name: "UltraTech Cement Ltd",
    sector: "Cement",
    about: {
      en: "India's largest cement maker - cement is a key material for building homes, roads and infrastructure.",
      hi: "भारत की सबसे बड़ी सीमेंट निर्माता कंपनी - सीमेंट घर, सड़क और इंफ्रास्ट्रक्चर बनाने के लिए एक ज़रूरी सामग्री है।",
      hx: "India ki sabse badi cement maker company - cement ghar, roads aur infrastructure banaane ke liye ek zaroori material hai.",
    },
    tip: {
      en: "Cement demand tracks construction activity closely - it tends to rise when housing and government infrastructure spending are both strong.",
      hi: "सीमेंट की मांग निर्माण गतिविधियों के साथ काफ़ी जुड़ी होती है - यह तब बढ़ती है जब आवास और सरकारी इंफ्रास्ट्रक्चर खर्च दोनों मज़बूत हों।",
      hx: "Cement ki demand construction activity ke saath kaafi judi hoti hai - yeh tab badhti hai jab housing aur government infrastructure spending dono strong hon.",
    },
    tags: ["NIFTY 50", "Large cap", "Cement"],
  },
  {
    symbol: "HCLTECH",
    name: "HCL Technologies Ltd",
    sector: "IT Services",
    about: {
      en: "A large IT services company - builds and manages software and technology systems for clients worldwide, mainly outside India.",
      hi: "एक बड़ी IT सेवा कंपनी - दुनिया भर के ग्राहकों के लिए सॉफ़्टवेयर और टेक्नोलॉजी सिस्टम बनाती और संभालती है, मुख्य रूप से भारत के बाहर।",
      hx: "Ek badi IT services company - duniya bhar ke clients ke liye software aur technology systems banaati aur manage karti hai, mainly India ke bahar.",
    },
    tip: {
      en: "Indian IT services companies earn most revenue in US dollars/euros but report in rupees - a weaker rupee can boost reported profit even with no change in actual business.",
      hi: "भारतीय IT सेवा कंपनियां ज़्यादातर रेवेन्यू अमेरिकी डॉलर/यूरो में कमाती हैं पर रुपये में रिपोर्ट करती हैं - कमज़ोर रुपया असली कारोबार में बिना किसी बदलाव के भी रिपोर्टेड मुनाफ़ा बढ़ा सकता है।",
      hx: "Indian IT services companies zyaadatar revenue US dollars/euros mein kamaati hain par rupees mein report karti hain - kamzor rupee actual business mein bina kisi change ke bhi reported profit badha sakta hai.",
    },
    tags: ["NIFTY 50", "Large cap", "IT Services"],
  },
  {
    symbol: "BSE",
    name: "BSE Ltd",
    sector: "Capital Markets",
    about: {
      en: "Runs the Bombay Stock Exchange, Asia's oldest stock exchange - earns fees from trading, listing and data services, not from the companies listed on it.",
      hi: "बॉम्बे स्टॉक एक्सचेंज चलाती है, जो एशिया का सबसे पुराना स्टॉक एक्सचेंज है - ट्रेडिंग, लिस्टिंग और डेटा सेवाओं से फ़ीस कमाती है, न कि उस पर लिस्टेड कंपनियों से।",
      hx: "Bombay Stock Exchange chalaati hai, jo Asia ka sabse purana stock exchange hai - trading, listing aur data services se fees kamaati hai, na ki usmein listed companies se.",
    },
    tip: {
      en: "An exchange's own revenue rises when trading activity is high (more trades = more fees) - so it can do well even in a falling market, as long as trading stays active.",
      hi: "एक्सचेंज का अपना रेवेन्यू तब बढ़ता है जब ट्रेडिंग गतिविधि ज़्यादा हो (ज़्यादा ट्रेड = ज़्यादा फ़ीस) - इसलिए गिरते बाज़ार में भी यह अच्छा कर सकता है, जब तक ट्रेडिंग सक्रिय बनी रहे।",
      hx: "Exchange ka apna revenue tab badhta hai jab trading activity zyaada ho (zyaada trades = zyaada fees) - isliye girte market mein bhi yeh accha kar sakta hai, jab tak trading active bani rahe.",
    },
    tags: ["NIFTY 50", "Large cap", "Capital Markets"],
  },
  {
    symbol: "JSWSTEEL",
    name: "JSW Steel Ltd",
    sector: "Metal",
    about: {
      en: "One of India's largest steelmakers - supplies steel for construction, automobiles and appliances, with plants across the country.",
      hi: "भारत की सबसे बड़ी स्टील कंपनियों में से एक - पूरे देश में प्लांट्स के साथ निर्माण, ऑटोमोबाइल और अप्लायंस के लिए स्टील सप्लाई करती है।",
      hx: "India ki sabse badi steel companies mein se ek - poore desh mein plants ke saath construction, automobiles aur appliances ke liye steel supply karti hai.",
    },
    tip: {
      en: "Steel is a 'commodity' - its price is set globally by supply and demand, so a steelmaker's profit can swing a lot even if it sells the exact same amount of steel.",
      hi: "स्टील एक 'कमोडिटी' है - इसकी कीमत दुनिया भर में मांग और आपूर्ति से तय होती है, इसलिए स्टील कंपनी का मुनाफ़ा काफ़ी बदल सकता है, भले ही वह उतनी ही मात्रा में स्टील बेचे।",
      hx: "Steel ek 'commodity' hai - iski price duniya bhar mein demand aur supply se decide hoti hai, isliye steel company ka profit kaafi badal sakta hai, bhale hi woh utni hi matra mein steel beche.",
    },
    tags: ["NIFTY 50", "Large cap", "Metal"],
  },
  {
    symbol: "POWERGRID",
    name: "Power Grid Corporation of India Ltd",
    sector: "Power",
    about: {
      en: "Owns and operates most of India's inter-state electricity transmission network - the high-voltage lines that carry power from generators to distribution companies.",
      hi: "भारत के अधिकांश अंतर-राज्यीय बिजली ट्रांसमिशन नेटवर्क की मालिक और संचालक है - वे हाई-वोल्टेज लाइनें जो बिजली उत्पादकों से वितरण कंपनियों तक पहुंचाती हैं।",
      hx: "India ke zyaadatar inter-state electricity transmission network ki owner aur operator hai - woh high-voltage lines jo power generators se distribution companies tak pahunchaati hain.",
    },
    tip: {
      en: "A transmission company earns a regulated, fixed return on the lines it builds - so its earnings tend to be steadier and more predictable than most other businesses.",
      hi: "ट्रांसमिशन कंपनी अपनी बनाई लाइनों पर एक नियंत्रित, तय रिटर्न कमाती है - इसलिए इसकी कमाई ज़्यादातर अन्य कारोबारों से ज़्यादा स्थिर और अनुमानित रहती है।",
      hx: "Transmission company apni banaai lines par ek regulated, fixed return kamaati hai - isliye iski earnings zyaadatar other businesses se zyaada stable aur predictable rehti hain.",
    },
    tags: ["NIFTY 50", "Large cap", "Power"],
  },
  {
    symbol: "GRASIM",
    name: "Grasim Industries Ltd",
    sector: "Cement",
    about: {
      en: "A diversified company - its main businesses are cement (via UltraTech) and viscose fibre (used in textiles), with interests in financial services too.",
      hi: "एक विविध कारोबार वाली कंपनी - इसके मुख्य कारोबार सीमेंट (अल्ट्राटेक के ज़रिए) और विस्कोस फ़ाइबर (कपड़ों में इस्तेमाल) हैं, साथ ही वित्तीय सेवाओं में भी हिस्सेदारी है।",
      hx: "Ek diversified company - iske main businesses cement (UltraTech ke zariye) aur viscose fibre (textiles mein use hota hai) hain, saath hi financial services mein bhi interest hai.",
    },
    tip: {
      en: "A 'holding'-style company like this one earns from several different businesses at once - its stock price often reflects the combined value of all of them, not just one.",
      hi: "इस तरह की 'होल्डिंग' जैसी कंपनी एक साथ कई अलग-अलग कारोबारों से कमाती है - इसके शेयर की कीमत अक्सर उन सभी की मिली-जुली वैल्यू दिखाती है, सिर्फ़ एक की नहीं।",
      hx: "Is tarah ki 'holding' jaisi company ek saath kai alag-alag businesses se kamaati hai - iske share ki price aksar un sabki mili-juli value dikhaati hai, sirf ek ki nahi.",
    },
    tags: ["NIFTY 50", "Large cap", "Cement"],
  },
  {
    symbol: "BAJAJ-AUTO",
    name: "Bajaj Auto Ltd",
    sector: "Automobile",
    about: {
      en: "One of India's largest two-wheeler and three-wheeler makers - known for motorcycles, scooters and auto-rickshaws sold in India and exported abroad.",
      hi: "भारत की सबसे बड़ी दोपहिया और तिपहिया निर्माता कंपनियों में से एक - मोटरसाइकिल, स्कूटर और ऑटो-रिक्शा के लिए जानी जाती है, जो भारत में बिकते हैं और विदेश भी निर्यात होते हैं।",
      hx: "India ki sabse badi two-wheeler aur three-wheeler maker companies mein se ek - motorcycles, scooters aur auto-rickshaws ke liye jaani jaati hai, jo India mein bikte hain aur videsh bhi export hote hain.",
    },
    tip: {
      en: "Two-wheeler sales are a useful signal of everyday consumer spending in India - they're a cheaper, more common purchase than a car, especially outside big cities.",
      hi: "दोपहिया वाहनों की बिक्री भारत में रोज़मर्रा के उपभोक्ता खर्च का एक उपयोगी संकेत है - ये कार से सस्ती और ज़्यादा आम खरीद हैं, खासकर बड़े शहरों के बाहर।",
      hx: "Two-wheelers ki sales India mein everyday consumer spending ka ek useful signal hai - yeh car se sasti aur zyaada common purchase hain, khaaskar bade shehron ke bahar.",
    },
    tags: ["NIFTY 50", "Large cap", "Automobile"],
  },
  {
    symbol: "INDIGO",
    name: "InterGlobe Aviation Ltd",
    sector: "Aviation",
    about: {
      en: "India's largest airline by passengers carried - runs a low-cost, no-frills domestic and international flight network.",
      hi: "यात्रियों की संख्या के हिसाब से भारत की सबसे बड़ी एयरलाइन - कम लागत वाली, सीमित सुविधाओं वाली घरेलू और अंतरराष्ट्रीय उड़ान सेवा चलाती है।",
      hx: "Passengers ke hisaab se India ki sabse badi airline - low-cost, no-frills domestic aur international flight network chalaati hai.",
    },
    tip: {
      en: "Airlines are very sensitive to fuel prices - jet fuel is one of their biggest costs, so a spike in oil prices can hurt profit even if ticket sales stay strong.",
      hi: "एयरलाइंस ईंधन की कीमतों के प्रति बहुत संवेदनशील होती हैं - जेट फ़्यूल इनकी सबसे बड़ी लागतों में से एक है, इसलिए तेल की कीमतों में उछाल मुनाफ़े को नुकसान पहुंचा सकता है, भले ही टिकट बिक्री मज़बूत बनी रहे।",
      hx: "Airlines fuel prices ke prati bahut sensitive hoti hain - jet fuel inki sabse badi costs mein se ek hai, isliye oil prices mein uchaal profit ko nuksaan pahuncha sakta hai, bhale hi ticket sales strong bani rahe.",
    },
    tags: ["NIFTY 50", "Large cap", "Aviation"],
  },
  {
    symbol: "COALINDIA",
    name: "Coal India Ltd",
    sector: "Mining",
    about: {
      en: "The world's largest coal-mining company by output, majority government-owned - supplies most of the coal used by India's power plants.",
      hi: "उत्पादन के हिसाब से दुनिया की सबसे बड़ी कोयला खनन कंपनी, जिसका अधिकांश हिस्सा सरकार के पास है - भारत के बिजली संयंत्रों में इस्तेमाल होने वाले ज़्यादातर कोयले की आपूर्ति करती है।",
      hx: "Output ke hisaab se duniya ki sabse badi coal-mining company, jiska zyadatar hissa government ke paas hai - India ke power plants mein use hone waale zyaadatar coal ki supply karti hai.",
    },
    tip: {
      en: "Coal India's prices are largely set by the government, not pure market forces - so its profit depends a lot on government policy, not just global coal prices.",
      hi: "कोल इंडिया की कीमतें ज़्यादातर सरकार तय करती है, सिर्फ़ बाज़ार की ताक़तों से नहीं - इसलिए इसका मुनाफ़ा काफ़ी हद तक सरकारी नीति पर निर्भर करता है, सिर्फ़ वैश्विक कोयला कीमतों पर नहीं।",
      hx: "Coal India ki prices zyaadatar government decide karti hai, sirf market forces se nahi - isliye iska profit kaafi hadd tak government policy par depend karta hai, sirf global coal prices par nahi.",
    },
    tags: ["NIFTY 50", "Large cap", "Mining"],
  },
  {
    symbol: "ADANIENT",
    name: "Adani Enterprises Ltd",
    sector: "Diversified",
    about: {
      en: "The flagship holding company of the Adani Group - incubates and grows new businesses (like airports, data centres and green energy) before they become separate listed companies.",
      hi: "अडानी ग्रुप की प्रमुख होल्डिंग कंपनी - नए कारोबारों (जैसे एयरपोर्ट, डेटा सेंटर और ग्रीन एनर्जी) को अलग लिस्टेड कंपनी बनने से पहले शुरू करती और बढ़ाती है।",
      hx: "Adani Group ki pramukh holding company - naye businesses (jaise airports, data centres aur green energy) ko alag listed company banne se pehle start karti aur badhaati hai.",
    },
    tip: {
      en: "A group's 'incubator' company often holds a mix of mature and brand-new businesses - its value can be harder to judge than a company with one clear, single business.",
      hi: "किसी ग्रुप की 'इनक्यूबेटर' कंपनी अक्सर परिपक्व और बिल्कुल नए कारोबारों का मिश्रण रखती है - इसकी वैल्यू आंकना एक स्पष्ट, अकेले कारोबार वाली कंपनी से ज़्यादा मुश्किल हो सकता है।",
      hx: "Kisi group ki 'incubator' company aksar mature aur bilkul naye businesses ka mix rakhti hai - iski value aankna ek clear, akele business waali company se zyaada mushkil ho sakta hai.",
    },
    tags: ["NIFTY 50", "Large cap", "Diversified"],
  },
  {
    symbol: "BAJAJFINSV",
    name: "Bajaj Finserv Ltd",
    sector: "NBFC",
    about: {
      en: "The financial-services holding company of the Bajaj Group - its businesses include life and general insurance, and it's also the parent of Bajaj Finance.",
      hi: "बजाज ग्रुप की वित्तीय सेवा होल्डिंग कंपनी - इसके कारोबारों में लाइफ़ और जनरल इंश्योरेंस शामिल हैं, और यह बजाज फाइनेंस की पैरेंट कंपनी भी है।",
      hx: "Bajaj Group ki financial-services holding company - iske businesses mein life aur general insurance shaamil hain, aur yeh Bajaj Finance ki parent company bhi hai.",
    },
    tip: {
      en: "An insurance business collects premiums today for a promise to pay out later - so judging its health means looking at reserves set aside for future claims, not just this year's premium income.",
      hi: "इंश्योरेंस कारोबार आज प्रीमियम लेता है, बाद में भुगतान करने के वादे के बदले - इसलिए इसकी सेहत आंकने के लिए भविष्य के दावों के लिए रखे गए रिज़र्व को देखना ज़रूरी है, सिर्फ़ इस साल की प्रीमियम आय को नहीं।",
      hx: "Insurance business aaj premium leta hai, baad mein payout karne ke vaade ke badle - isliye iski health aankne ke liye future claims ke liye rakhe gaye reserves ko dekhna zaroori hai, sirf is saal ki premium income ko nahi.",
    },
    tags: ["NIFTY 50", "Large cap", "NBFC"],
  },
  {
    symbol: "EICHERMOT",
    name: "Eicher Motors Ltd",
    sector: "Automobile",
    about: {
      en: "Makes Royal Enfield motorcycles - a well-known mid-size motorcycle brand in India, also exported to other countries.",
      hi: "रॉयल एनफ़ील्ड मोटरसाइकिल बनाती है - भारत में एक जाना-पहचाना मिड-साइज़ मोटरसाइकिल ब्रांड, जो दूसरे देशों में भी निर्यात होता है।",
      hx: "Royal Enfield motorcycles banaati hai - India mein ek jaana-pehchaana mid-size motorcycle brand, jo doosre countries mein bhi export hota hai.",
    },
    tip: {
      en: "A premium motorcycle maker depends on discretionary spending - customers buying it for enjoyment, not daily commuting - so sales can be more sensitive to how confident people feel about spending.",
      hi: "एक प्रीमियम मोटरसाइकिल निर्माता गैर-ज़रूरी खर्च पर निर्भर करता है - ग्राहक इसे मनोरंजन के लिए खरीदते हैं, रोज़ाना आने-जाने के लिए नहीं - इसलिए बिक्री लोगों के खर्च करने को लेकर भरोसे पर ज़्यादा निर्भर हो सकती है।",
      hx: "Ek premium motorcycle maker discretionary spending par depend karta hai - customers ise enjoyment ke liye khareedte hain, daily commute ke liye nahi - isliye sales logon ke spending confidence par zyaada depend kar sakti hai.",
    },
    tags: ["NIFTY 50", "Large cap", "Automobile"],
  },
  {
    symbol: "NESTLEIND",
    name: "Nestle India Ltd",
    sector: "FMCG",
    about: {
      en: "Makes packaged food and beverage brands in India - including Maggi noodles, Nescafe coffee and KitKat - part of the global Nestle group.",
      hi: "भारत में पैकेज्ड फ़ूड और बेवरेज ब्रांड बनाती है - जिनमें मैगी नूडल्स, नेस्कैफ़े कॉफ़ी और किटकैट शामिल हैं - यह वैश्विक नेस्ले ग्रुप का हिस्सा है।",
      hx: "India mein packaged food aur beverage brands banaati hai - jinmein Maggi noodles, Nescafe coffee aur KitKat shaamil hain - yeh global Nestle group ka hissa hai.",
    },
    tip: {
      en: "FMCG (fast-moving consumer goods) companies sell small, frequently-repurchased items - their sales tend to be steadier than 'big-ticket' purchases like cars or homes.",
      hi: "FMCG (तेज़ी से बिकने वाले उपभोक्ता सामान) कंपनियां छोटी, बार-बार खरीदी जाने वाली चीज़ें बेचती हैं - इनकी बिक्री कार या घर जैसी 'बड़ी' खरीद से ज़्यादा स्थिर रहती है।",
      hx: "FMCG (fast-moving consumer goods) companies choti, baar-baar khareedi jaane waali cheezein bechti hain - inki sales car ya ghar jaisi 'big-ticket' purchases se zyaada stable rehti hain.",
    },
    tags: ["NIFTY 50", "Large cap", "FMCG"],
  },
  {
    symbol: "TECHM",
    name: "Tech Mahindra Ltd",
    sector: "IT Services",
    about: {
      en: "An IT services company, part of the Mahindra Group - builds and manages software systems for clients worldwide, with a strong focus on telecom companies.",
      hi: "एक IT सेवा कंपनी, जो महिंद्रा ग्रुप का हिस्सा है - दुनिया भर के ग्राहकों के लिए सॉफ़्टवेयर सिस्टम बनाती और संभालती है, खासकर टेलीकॉम कंपनियों पर ध्यान केंद्रित करते हुए।",
      hx: "Ek IT services company, jo Mahindra Group ka hissa hai - duniya bhar ke clients ke liye software systems banaati aur manage karti hai, khaaskar telecom companies par focus karte hue.",
    },
    tip: {
      en: "Indian IT services companies earn most revenue in US dollars/euros but report in rupees - a weaker rupee can boost reported profit even with no change in actual business.",
      hi: "भारतीय IT सेवा कंपनियां ज़्यादातर रेवेन्यू अमेरिकी डॉलर/यूरो में कमाती हैं पर रुपये में रिपोर्ट करती हैं - कमज़ोर रुपया असली कारोबार में बिना किसी बदलाव के भी रिपोर्टेड मुनाफ़ा बढ़ा सकता है।",
      hx: "Indian IT services companies zyaadatar revenue US dollars/euros mein kamaati hain par rupees mein report karti hain - kamzor rupee actual business mein bina kisi change ke bhi reported profit badha sakta hai.",
    },
    tags: ["NIFTY 50", "Large cap", "IT Services"],
  },
  {
    symbol: "ONGC",
    name: "Oil and Natural Gas Corporation Ltd",
    sector: "Oil & Gas",
    about: {
      en: "India's largest oil and gas explorer and producer, majority government-owned - drills for crude oil and natural gas within India.",
      hi: "भारत की सबसे बड़ी तेल और गैस खोज और उत्पादन कंपनी, जिसका अधिकांश हिस्सा सरकार के पास है - भारत के भीतर कच्चे तेल और प्राकृतिक गैस की खुदाई करती है।",
      hx: "India ki sabse badi oil aur gas exploration aur production company, jiska zyadatar hissa government ke paas hai - India ke andar crude oil aur natural gas ki khudaai karti hai.",
    },
    tip: {
      en: "An oil producer's profit is closely tied to global crude oil prices - when oil prices rise, producers like this one tend to earn more per barrel sold.",
      hi: "तेल उत्पादक कंपनी का मुनाफ़ा वैश्विक कच्चे तेल की कीमतों से काफ़ी जुड़ा होता है - जब तेल की कीमतें बढ़ती हैं, तो इस जैसी उत्पादक कंपनियां आमतौर पर प्रति बैरल ज़्यादा कमाती हैं।",
      hx: "Oil producer company ka profit global crude oil prices se kaafi juda hota hai - jab oil prices badhti hain, toh is jaisi producer companies aam taur par per barrel zyaada kamaati hain.",
    },
    tags: ["NIFTY 50", "Large cap", "Oil & Gas"],
  },
  {
    symbol: "TRENT",
    name: "Trent Ltd",
    sector: "Retail",
    about: {
      en: "Runs Westside, Zudio and other retail store chains in India, part of the Tata Group - sells clothing, footwear and home products.",
      hi: "भारत में वेस्टसाइड, ज़ुडियो और अन्य रिटेल स्टोर चेन चलाती है, जो टाटा ग्रुप का हिस्सा है - कपड़े, जूते और घरेलू सामान बेचती है।",
      hx: "India mein Westside, Zudio aur other retail store chains chalaati hai, jo Tata Group ka hissa hai - clothing, footwear aur home products bechti hai.",
    },
    tip: {
      en: "A retail chain's growth often comes from opening new stores - watching how fast a company adds stores can be as telling as its existing stores' sales.",
      hi: "रिटेल चेन की ग्रोथ अक्सर नए स्टोर खोलने से आती है - कंपनी कितनी तेज़ी से स्टोर जोड़ रही है, यह देखना उसके मौजूदा स्टोर की बिक्री जितना ही ज़रूरी हो सकता है।",
      hx: "Retail chain ki growth aksar naye stores khulne se aati hai - company kitni tezi se stores add kar rahi hai, yeh dekhna uske existing stores ki sales jitna hi zaroori ho sakta hai.",
    },
    tags: ["NIFTY 50", "Large cap", "Retail"],
  },
  {
    symbol: "APOLLOHOSP",
    name: "Apollo Hospitals Enterprise Ltd",
    sector: "Healthcare",
    about: {
      en: "One of India's largest private hospital chains - also runs pharmacies and a health-tech/diagnostics business.",
      hi: "भारत की सबसे बड़ी निजी अस्पताल चेन में से एक - फ़ार्मेसी और हेल्थ-टेक/डायग्नोस्टिक्स कारोबार भी चलाती है।",
      hx: "India ki sabse badi private hospital chains mein se ek - pharmacies aur health-tech/diagnostics business bhi chalaati hai.",
    },
    tip: {
      en: "A hospital chain's profitability depends a lot on 'occupancy' - how full its beds are - and the mix of simple versus complex, higher-paying treatments it provides.",
      hi: "अस्पताल चेन का मुनाफ़ा काफ़ी हद तक 'ऑक्यूपेंसी' पर निर्भर करता है - यानी उसके बेड कितने भरे हैं - और वह सामान्य बनाम जटिल, ज़्यादा कमाई वाले इलाज कितने देती है।",
      hx: "Hospital chain ka profit kaafi hadd tak 'occupancy' par depend karta hai - yaani uske beds kitne bhare hain - aur woh simple versus complex, zyaada kamaai waale treatments kitne deti hai.",
    },
    tags: ["NIFTY 50", "Large cap", "Healthcare"],
  },
  {
    symbol: "SBILIFE",
    name: "SBI Life Insurance Company Ltd",
    sector: "Insurance",
    about: {
      en: "A life insurance company, majority owned by State Bank of India - sells life cover, savings and retirement insurance plans.",
      hi: "एक जीवन बीमा कंपनी, जिसका अधिकांश हिस्सा स्टेट बैंक ऑफ़ इंडिया के पास है - लाइफ़ कवर, बचत और रिटायरमेंट बीमा योजनाएं बेचती है।",
      hx: "Ek life insurance company, jiska zyadatar hissa State Bank of India ke paas hai - life cover, savings aur retirement insurance plans bechti hai.",
    },
    tip: {
      en: "An insurance business collects premiums today for a promise to pay out later - so judging its health means looking at reserves set aside for future claims, not just this year's premium income.",
      hi: "इंश्योरेंस कारोबार आज प्रीमियम लेता है, बाद में भुगतान करने के वादे के बदले - इसलिए इसकी सेहत आंकने के लिए भविष्य के दावों के लिए रखे गए रिज़र्व को देखना ज़रूरी है, सिर्फ़ इस साल की प्रीमियम आय को नहीं।",
      hx: "Insurance business aaj premium leta hai, baad mein payout karne ke vaade ke badle - isliye iski health aankne ke liye future claims ke liye rakhe gaye reserves ko dekhna zaroori hai, sirf is saal ki premium income ko nahi.",
    },
    tags: ["NIFTY 50", "Large cap", "Insurance"],
  },
  {
    symbol: "DRREDDY",
    name: "Dr. Reddy's Laboratories Ltd",
    sector: "Pharmaceuticals",
    about: {
      en: "One of India's largest pharmaceutical companies - makes generic medicines sold in India, the US and other countries.",
      hi: "भारत की सबसे बड़ी दवा कंपनियों में से एक - भारत, अमेरिका और अन्य देशों में बेची जाने वाली जेनेरिक दवाइयाँ बनाती है।",
      hx: "India ki sabse badi pharma companies mein se ek - India, USA aur other countries mein bechi jaane waali generic medicines banaati hai.",
    },
    tip: {
      en: "Pharma companies' profits often depend on patents and regulatory approvals (like from the US FDA) - a single approval or rejection can move the stock a lot.",
      hi: "दवा कंपनियों का मुनाफ़ा अक्सर पेटेंट और नियामक मंज़ूरी (जैसे अमेरिकी FDA से) पर निर्भर करता है - एक मंज़ूरी या अस्वीकृति शेयर को काफ़ी हिला सकती है।",
      hx: "Pharma companies ka profit often patents aur regulatory approvals (jaise US FDA se) par depend karta hai - ek approval ya rejection stock ko kaafi hila sakta hai.",
    },
    tags: ["NIFTY 50", "Large cap", "Pharmaceuticals"],
  },
  {
    symbol: "CIPLA",
    name: "Cipla Ltd",
    sector: "Pharmaceuticals",
    about: {
      en: "One of India's largest pharmaceutical companies, known especially for respiratory (asthma/lung) medicines, sold in India and overseas.",
      hi: "भारत की सबसे बड़ी दवा कंपनियों में से एक, जो खासकर श्वसन (अस्थमा/फेफड़े) की दवाइयों के लिए जानी जाती है, जो भारत और विदेशों में बेची जाती हैं।",
      hx: "India ki sabse badi pharma companies mein se ek, jo khaaskar respiratory (asthma/lungs) ki medicines ke liye jaani jaati hai, jo India aur videshon mein bikti hain.",
    },
    tip: {
      en: "Pharma companies' profits often depend on patents and regulatory approvals (like from the US FDA) - a single approval or rejection can move the stock a lot.",
      hi: "दवा कंपनियों का मुनाफ़ा अक्सर पेटेंट और नियामक मंज़ूरी (जैसे अमेरिकी FDA से) पर निर्भर करता है - एक मंज़ूरी या अस्वीकृति शेयर को काफ़ी हिला सकती है।",
      hx: "Pharma companies ka profit often patents aur regulatory approvals (jaise US FDA se) par depend karta hai - ek approval ya rejection stock ko kaafi hila sakta hai.",
    },
    tags: ["NIFTY 50", "Large cap", "Pharmaceuticals"],
  },
  {
    symbol: "JIOFIN",
    name: "Jio Financial Services Ltd",
    sector: "NBFC",
    about: {
      en: "A financial-services company spun off from Reliance Industries - offers consumer lending, insurance distribution and payments, still building out its full product range.",
      hi: "रिलायंस इंडस्ट्रीज से अलग हुई एक वित्तीय सेवा कंपनी - उपभोक्ता कर्ज़, बीमा वितरण और भुगतान सेवाएं देती है, और अभी अपनी पूरी प्रोडक्ट रेंज बना रही है।",
      hx: "Reliance Industries se alag hui ek financial-services company - consumer lending, insurance distribution aur payments services deti hai, aur abhi apni puri product range bana rahi hai.",
    },
    tip: {
      en: "A newly-listed financial company often has little track record yet - its past isn't much of a guide, so its results each quarter matter more while the business is still young.",
      hi: "हाल ही में लिस्ट हुई वित्तीय कंपनी के पास अक्सर ज़्यादा इतिहास नहीं होता - उसका अतीत ज़्यादा मार्गदर्शक नहीं होता, इसलिए कारोबार के अभी नया होने पर हर तिमाही के नतीजे ज़्यादा मायने रखते हैं।",
      hx: "Recently listed financial company ke paas aksar zyaada track record nahi hota - uska past zyaada guide nahi hota, isliye business ke abhi naya hone par har quarter ke results zyaada matter karte hain.",
    },
    tags: ["NIFTY 50", "Large cap", "NBFC"],
  },
  {
    symbol: "MAXHEALTH",
    name: "Max Healthcare Institute Ltd",
    sector: "Healthcare",
    about: {
      en: "Runs a chain of private hospitals in North India - offers a range of medical specialities from general care to complex surgery.",
      hi: "उत्तर भारत में निजी अस्पतालों की एक चेन चलाती है - सामान्य देखभाल से लेकर जटिल सर्जरी तक कई मेडिकल विशेषज्ञताएं देती है।",
      hx: "North India mein private hospitals ki ek chain chalaati hai - general care se lekar complex surgery tak kai medical specialities deti hai.",
    },
    tip: {
      en: "A hospital chain's profitability depends a lot on 'occupancy' - how full its beds are - and the mix of simple versus complex, higher-paying treatments it provides.",
      hi: "अस्पताल चेन का मुनाफ़ा काफ़ी हद तक 'ऑक्यूपेंसी' पर निर्भर करता है - यानी उसके बेड कितने भरे हैं - और वह सामान्य बनाम जटिल, ज़्यादा कमाई वाले इलाज कितने देती है।",
      hx: "Hospital chain ka profit kaafi hadd tak 'occupancy' par depend karta hai - yaani uske beds kitne bhare hain - aur woh simple versus complex, zyaada kamaai waale treatments kitne deti hai.",
    },
    tags: ["NIFTY 50", "Large cap", "Healthcare"],
  },
  {
    symbol: "TATACONSUM",
    name: "Tata Consumer Products Ltd",
    sector: "FMCG",
    about: {
      en: "Sells packaged food and beverages, including Tata Tea, Tata Salt and Tata Coffee brands - part of the Tata Group.",
      hi: "पैकेज्ड फ़ूड और बेवरेज बेचती है, जिनमें टाटा टी, टाटा सॉल्ट और टाटा कॉफ़ी ब्रांड शामिल हैं - यह टाटा ग्रुप का हिस्सा है।",
      hx: "Packaged food aur beverages bechti hai, jinmein Tata Tea, Tata Salt aur Tata Coffee brands shaamil hain - yeh Tata Group ka hissa hai.",
    },
    tip: {
      en: "FMCG (fast-moving consumer goods) companies sell small, frequently-repurchased items - their sales tend to be steadier than 'big-ticket' purchases like cars or homes.",
      hi: "FMCG (तेज़ी से बिकने वाले उपभोक्ता सामान) कंपनियां छोटी, बार-बार खरीदी जाने वाली चीज़ें बेचती हैं - इनकी बिक्री कार या घर जैसी 'बड़ी' खरीद से ज़्यादा स्थिर रहती है।",
      hx: "FMCG (fast-moving consumer goods) companies choti, baar-baar khareedi jaane waali cheezein bechti hain - inki sales car ya ghar jaisi 'big-ticket' purchases se zyaada stable rehti hain.",
    },
    tags: ["NIFTY 50", "Large cap", "FMCG"],
  },
  {
    symbol: "HDFCLIFE",
    name: "HDFC Life Insurance Company Ltd",
    sector: "Insurance",
    about: {
      en: "A life insurance company, part of the HDFC group - sells life cover, savings, retirement and protection insurance plans.",
      hi: "एक जीवन बीमा कंपनी, जो HDFC ग्रुप का हिस्सा है - लाइफ़ कवर, बचत, रिटायरमेंट और प्रोटेक्शन बीमा योजनाएं बेचती है।",
      hx: "Ek life insurance company, jo HDFC group ka hissa hai - life cover, savings, retirement aur protection insurance plans bechti hai.",
    },
    tip: {
      en: "An insurance business collects premiums today for a promise to pay out later - so judging its health means looking at reserves set aside for future claims, not just this year's premium income.",
      hi: "इंश्योरेंस कारोबार आज प्रीमियम लेता है, बाद में भुगतान करने के वादे के बदले - इसलिए इसकी सेहत आंकने के लिए भविष्य के दावों के लिए रखे गए रिज़र्व को देखना ज़रूरी है, सिर्फ़ इस साल की प्रीमियम आय को नहीं।",
      hx: "Insurance business aaj premium leta hai, baad mein payout karne ke vaade ke badle - isliye iski health aankne ke liye future claims ke liye rakhe gaye reserves ko dekhna zaroori hai, sirf is saal ki premium income ko nahi.",
    },
    tags: ["NIFTY 50", "Large cap", "Insurance"],
  },
];

async function seed() {
  for (const inst of INSTRUMENTS) {
    await db
      .insert(instruments)
      .values({
        symbol: inst.symbol,
        name: inst.name,
        sector: inst.sector,
        about: inst.about,
        tip: inst.tip,
        tags: inst.tags,
        featured: true,
      })
      .onConflictDoNothing({ target: instruments.symbol });
  }
  console.log(
    `Seeded ${INSTRUMENTS.length} instrument(s) (existing rows, if any, were left untouched).`,
  );
}

seed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
