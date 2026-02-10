/**
 * Curated real supply chain data for wooga.com demo.
 * All entries sourced from live ads.txt/sellers.json files (Feb 2026).
 * Subset of ~20 ads.txt entries producing ~30 paths across 5 hops with varied break types.
 *
 * Converted from TypeScript to vanilla JS (removed type annotations).
 */

export const CURATED_ADS_TXT = {
  'wooga.com': `ownerdomain=wooga.com

# Google (DIRECT - sellers.json 404 = SELLERS_JSON_UNAVAILABLE)
google.com, pub-8322276238898958, DIRECT, f08c47fec0942fa0

# AniView (DIRECT + PUBLISHER = VALID)
aniview.com, 68a6b8f191a7be8d530b0849, DIRECT, 78b21b97965ec3f8

# RichAudience (RESELLER + BOTH = VALID, chains to intermediaries)
richaudience.com, 1ru8dKmJJV, RESELLER

# RubiconProject (RESELLER + INTERMEDIARY = VALID, points to richaudience)
rubiconproject.com, 13510, RESELLER, 0bfd66d529a55807

# PubMatic (RESELLER + INTERMEDIARY = VALID, points to richaudience)
pubmatic.com, 81564, RESELLER, 5d62403b186f2ace

# Sharethrough (RESELLER + INTERMEDIARY = VALID, points to flashb.id)
sharethrough.com, 332baa08, RESELLER, d53b998a7bd4ecd2

# SmartAdServer (RESELLER + INTERMEDIARY = VALID, points to flashb.id)
smartadserver.com, 3389, RESELLER, 060d053dcf45cbf3

# Adform (RESELLER + INTERMEDIARY = VALID, points to flashb.id)
adform.com, 3125, RESELLER

# AppNexus (RESELLER + INTERMEDIARY = VALID, points to richaudience)
appnexus.com, 8233, RESELLER, f5ab79cb980f11d1

# TripLeLift (RESELLER + BOTH = VALID, points to sparteo)
triplelift.com, 9267, RESELLER, 6c33edb13117fd86

# Smaato (RESELLER + INTERMEDIARY = VALID, points to aniview)
smaato.com, 1100059450, RESELLER, 07bcf65f187117b4

# iion (RESELLER + INTERMEDIARY = VALID, points to aniview)
iion.io, 12561, RESELLER, 013a29748465dc57

# LoopMe (RESELLER + INTERMEDIARY = VALID, points to smilewanted)
loopme.com, 11468, RESELLER, 6c5b49d96ec1b458

# OpenX (RESELLER - NOT FOUND in sellers.json = MISSING_IN_SELLERS_JSON)
openx.com, 559911747, RESELLER, 6a698e2ec38604c6

# FlashB (DIRECT + INTERMEDIARY = RELATIONSHIP_MISMATCH)
flashb.id, c295d1a2-ea6d-54bb-b1b4-dd4b46eb1ed9, DIRECT

# PlayStream (RESELLER - no sellers.json = SELLERS_JSON_UNAVAILABLE)
playstream.media, 911, RESELLER

# TrustedStack (DIRECT + PUBLISHER = VALID)
trustedstack.com, TS24FF16G, DIRECT

# PubMatic second entry (RESELLER + INTERMEDIARY = VALID)
pubmatic.com, 156538, RESELLER, 5d62403b186f2ace
`,

  'weather.com': `OWNERDOMAIN=weather.com
MANAGERDOMAIN=bcn.group, DE

#Prebid - DIRECT relationships (hop 1 from SSP view)
openx.com, 541070806, DIRECT, 6a698e2ec38604c6
openx.com, 564223646, DIRECT, 6a698e2ec38604c6
openx.com, 537149464, DIRECT, 6a698e2ec38604c6
openx.com, 561038207, DIRECT, 6a698e2ec38604c6
indexexchange.com, 182970, DIRECT
indexexchange.com, 213424, DIRECT
indexexchange.com, 184272, DIRECT
indexexchange.com, 192624, DIRECT
pubmatic.com, 159423, DIRECT, 5d62403b186f2ace
pubmatic.com, 157208, DIRECT, 5d62403b186f2ace
pubmatic.com, 156355, DIRECT, 5d62403b186f2ace
rubiconproject.com, 10738, DIRECT, 0bfd66d529a55807
google.com, pub-9867995726204524, DIRECT, f08c47fec0942fa0
taboola.com, 1187, DIRECT, c228e6794e811952
sharethrough.com, fb64f158, DIRECT, d53b998a7bd4ecd2
sharethrough.com, XRQMg9uC, DIRECT, d53b998a7bd4ecd2

#RESELLER via intermediaries (hop 2 from SSP view)
openx.com, 537153564, RESELLER, 6a698e2ec38604c6 #undertone
openx.com, 541056459, RESELLER, 6a698e2ec38604c6 #mobilefuse
openx.com, 540274407, RESELLER, 6a698e2ec38604c6 #Sharethrough
openx.com, 539154393, RESELLER #taboola
pubmatic.com, 166748, RESELLER, 5d62403b186f2ace #teal
pubmatic.com, 156813, RESELLER, 5d62403b186f2ace #openweb
pubmatic.com, 157743, RESELLER, 5d62403b186f2ace #seedtag
pubmatic.com, 156307, RESELLER, 5d62403b186f2ace #taboola
rubiconproject.com, 17184, RESELLER, 0bfd66d529a55807 #openweb
rubiconproject.com, 27460, RESELLER, 0bfd66d529a55807 #teal
rubiconproject.com, 16698, RESELLER, 0bfd66d529a55807 #taboola
indexexchange.com, 183753, RESELLER #bounceX
indexexchange.com, 183756, RESELLER #taboola
google.com, pub-3677668629134422, RESELLER, f08c47fec0942fa0 #taboola
sharethrough.com, RVhuFS44, RESELLER, d53b998a7bd4ecd2 #taboola
`,

  'bbc.com': `OWNERDOMAIN=bbc.com
CONTACT=adstxt@bbc.com

# DIRECT to SSPs (hop 1)
openx.com, 540222416, DIRECT, 6a698e2ec38604c6
openx.com, 557333401, DIRECT, 6a698e2ec38604c6
openx.com, 563701590, DIRECT, 6a698e2ec38604c6
indexexchange.com, 184803, DIRECT, 50b1c356f2c5c8fc
indexexchange.com, 199703, DIRECT, 50b1c356f2c5c8fc
indexexchange.com, 213599, DIRECT, 50b1c356f2c5c8fc
pubmatic.com, 157339, DIRECT, 5d62403b186f2ace
pubmatic.com, 161842, DIRECT, 5d62403b186f2ace
pubmatic.com, 166129, DIRECT, 5d62403b186f2ace
rubiconproject.com, 17264, DIRECT, 0bfd66d529a55807
rubiconproject.com, 12198, DIRECT, 0bfd66d529a55807
google.com, pub-2855034486820621, DIRECT, f08c47fec0942fa0
taboola.com, 1377356, DIRECT, c228e6794e811952
taboola.com, 1377353, DIRECT, c228e6794e811952

# RESELLER via intermediaries (hop 2)
openx.com, 537153564, RESELLER, 6a698e2ec38604c6 #undertone
openx.com, 540731760, RESELLER, 6a698e2ec38604c6 #ozone
pubmatic.com, 160557, RESELLER, 5d62403b186f2ace #ozone
indexexchange.com, 206233, RESELLER, 50b1c356f2c5c8fc #ozone
`,

  'espn.com': `OWNERDOMAIN=disney.com
inventorypartnerdomain=mlb.com

# DIRECT to SSPs (hop 1)
openx.com, 564146156, DIRECT, 6a698e2ec38604c6
openx.com, 541177116, DIRECT, 6a698e2ec38604c6
openx.com, 563905670, DIRECT, 6a698e2ec38604c6
indexexchange.com, 192386, DIRECT
indexexchange.com, 191125, DIRECT
indexexchange.com, 183816, DIRECT
rubiconproject.com, 12106, DIRECT, 0bfd66d529a55807
rubiconproject.com, 13042, DIRECT, 0bfd66d529a55807
rubiconproject.com, 21416, DIRECT, 0bfd66d529a55807
google.com, pub-5653662817748324, DIRECT
google.com, pub-7154879651992621, DIRECT
taboola.com, 1387108, DIRECT, c228e6794e811952

# RESELLER via intermediaries (hop 2)
openx.com, 540362347, RESELLER, 6a698e2ec38604c6
openx.com, 540274407, RESELLER, 6a698e2ec38604c6 #sharethrough
openx.com, 539154393, RESELLER #taboola
rubiconproject.com, 21134, RESELLER, 0bfd66d529a55807 #wideorbit
rubiconproject.com, 16698, RESELLER, 0bfd66d529a55807 #taboola
indexexchange.com, 183756, RESELLER #taboola
pubmatic.com, 156307, RESELLER, 5d62403b186f2ace #taboola
`,

  'washingtonpost.com': `OWNERDOMAIN=washingtonpost.com

# DIRECT to SSPs (hop 1)
openx.com, 537108359, DIRECT
openx.com, 539044014, DIRECT
openx.com, 537154106, DIRECT, 6a698e2ec38604c6

# RESELLER via intermediaries (hop 2)
openx.com, 540393169, RESELLER, 6a698e2ec38604c6
openx.com, 540362347, RESELLER, 6a698e2ec38604c6 #outbrain
openx.com, 541153847, RESELLER, 6a698e2ec38604c6
openx.com, 543174347, RESELLER, 6a698e2ec38604c6
openx.com, 540731760, RESELLER, 6a698e2ec38604c6
`,
};

/**
 * Curated sellers.json data - only the entries relevant to the wooga demo.
 * Each domain maps to a sellers.json response body with just the needed sellers.
 */
export const CURATED_SELLERS_JSON = {
  'aniview.com': JSON.stringify({
    contact_email: "prebid@aniview.com",
    version: "1.0",
    sellers: [
      { seller_id: "68a6b8f191a7be8d530b0849", seller_type: "PUBLISHER", name: "Wooga", domain: "wooga.com" },
      { seller_id: "620652925fedba0cc07b0af5", seller_type: "INTERMEDIARY", name: "DropGalaxy", domain: "dropgalaxy.com" },
      { seller_id: "64f45f9bb2bea5ce6e055636", seller_type: "INTERMEDIARY", name: "BataStimor", domain: "batastimor.com" },
    ],
  }),

  'richaudience.com': JSON.stringify({
    contact_email: "info@richaudience.com",
    version: "1.0",
    sellers: [
      { seller_id: "1ru8dKmJJV", seller_type: "BOTH", name: "Aniview Inc", domain: "aniview.com" },
      { seller_id: "6w9WEDgsZT", seller_type: "BOTH", name: "Sibbo Ventures", domain: "sibboventures.com" },
      { seller_id: "ns9qrKJLKD", seller_type: "BOTH", name: "Seedtag Advertising", domain: "seedtag.com" },
      { seller_id: "1XvIoD5o0S", seller_type: "BOTH", name: "Venatus Media", domain: "venatus.com" },
      { seller_id: "06EhCbcfZK", seller_type: "BOTH", name: "Sun Media", domain: "sunmedia.tv" },
    ],
  }),

  'rubiconproject.com': JSON.stringify({
    contact_email: "support@rubiconproject.com",
    version: "1.0",
    sellers: [
      { seller_id: "1016", seller_type: "PUBLISHER", name: "The Meet Group Inc", domain: "meetme.com" },
      { seller_id: "1019", seller_type: "PUBLISHER", name: "VerticalScope Inc.", domain: "verticalscope.com" },
      { seller_id: "1110", seller_type: "PUBLISHER", name: "DeviantArt, Inc.", domain: "deviantart.com" },
      { seller_id: "3029", seller_type: "PUBLISHER", name: "Salon.com, LLC", domain: "salon.com" },
      { seller_id: "4252", seller_type: "PUBLISHER", name: "Electronic Arts, Inc.", domain: "ea.com" },
      { seller_id: "6278", seller_type: "PUBLISHER", name: "Merriam-Webster, Inc.", domain: "britannica.com" },
      { seller_id: "6317", seller_type: "PUBLISHER", name: "Urban Dictionary", domain: "urbandictionary.com" },
      { seller_id: "6477", seller_type: "PUBLISHER", name: "CareerBuilder LLC", domain: "careerbuilder.com" },
      { seller_id: "7313", seller_type: "PUBLISHER", name: "Jagex Limited", domain: "jagex.com" },
      { seller_id: "7450", seller_type: "PUBLISHER", name: "Fandom, Inc.", domain: "fandom.com" },
      { seller_id: "7470", seller_type: "PUBLISHER", name: "Vox Media Inc.", domain: "voxmedia.com" },
      { seller_id: "7476", seller_type: "PUBLISHER", name: "Tribune Interactive, Inc.", domain: "tribpub.com" },
      { seller_id: "7685", seller_type: "PUBLISHER", name: "Salem Media Group", domain: "townhall.com" },
      { seller_id: "7706", seller_type: "PUBLISHER", name: "Bauer Advertising Ltd", domain: "bauermedia.co.uk" },
      { seller_id: "13510", name: "Rich Audience Technologies SL", domain: "richaudience.com", seller_type: "INTERMEDIARY" },
    ],
  }),

  'pubmatic.com': JSON.stringify({
    contact_email: "support@pubmatic.com",
    version: "1.0",
    sellers: [
      { seller_id: "20977", seller_type: "PUBLISHER", name: "MSNBC Inc.", domain: "nbc.com" },
      { seller_id: "23105", seller_type: "PUBLISHER", name: "Times Internet Limited", domain: "indiatimes.com" },
      { seller_id: "27180", seller_type: "PUBLISHER", name: "Politico, LLC", domain: "politico.com" },
      { seller_id: "27332", seller_type: "PUBLISHER", name: "Deseret Digital Media", domain: "ksl.com" },
      { seller_id: "28489", seller_type: "PUBLISHER", name: "Tegna Inc", domain: "tegna.com" },
      { seller_id: "32637", seller_type: "PUBLISHER", name: "Zillow, Inc", domain: "zillow.com" },
      { seller_id: "34576", seller_type: "PUBLISHER", name: "AccuWeather International, Inc.", domain: "accuweather.com" },
      { seller_id: "37576", seller_type: "PUBLISHER", name: "Meredith Corporation", domain: "allrecipes.com" },
      { seller_id: "33496", seller_type: "PUBLISHER", name: "ESPN Australia Pty Ltd.", domain: "disney.com" },
      { seller_id: "57752", seller_type: "PUBLISHER", name: "Gannett/USA Today Network", domain: "gannett.com" },
      { seller_id: "68540", seller_type: "PUBLISHER", name: "Drugsite Trust", domain: "drugs.com" },
      { seller_id: "70012", seller_type: "PUBLISHER", name: "Tech Target, Inc.", domain: "techtarget.com" },
      { seller_id: "70819", seller_type: "PUBLISHER", name: "ScoreMobile Inc.", domain: "thescore.com" },
      { seller_id: "81564", name: "Rich Audience Technologies SL", domain: "richaudience.com", seller_type: "INTERMEDIARY" },
      { seller_id: "156538", name: "Rich Audience Technologies SL", domain: "richaudience.com", seller_type: "INTERMEDIARY" },
    ],
  }),

  'sharethrough.com': JSON.stringify({
    contact_email: "ops@sharethrough.com",
    version: "1.0",
    sellers: [
      { seller_id: "332baa08", name: "Meetscale - Prebid Server Side (Actirise)", domain: "flashb.id", seller_type: "INTERMEDIARY" },
    ],
  }),

  'smartadserver.com': JSON.stringify({
    contact_email: "adops@smartadserver.com",
    version: "1.0",
    sellers: [
      { seller_id: "3389", domain: "flashb.id", is_confidential: 0, name: "Meetscale", seller_type: "INTERMEDIARY" },
    ],
  }),

  'adform.com': JSON.stringify({
    contact_email: "info@adform.com",
    version: "1.0",
    sellers: [
      { seller_id: "3125", seller_type: "INTERMEDIARY", domain: "flashb.id", name: "Meetscale" },
    ],
  }),

  'appnexus.com': JSON.stringify({
    contact_email: "support@appnexus.com",
    version: "1.0",
    sellers: [
      { seller_id: "8233", seller_type: "INTERMEDIARY", domain: "richaudience.com", name: "RICH AUDIENCE TECHNOLOGIES SL" },
    ],
  }),

  'triplelift.com': JSON.stringify({
    contact_email: "info@triplelift.com",
    version: "1.0",
    sellers: [
      { seller_id: "3", seller_type: "PUBLISHER", name: "People Inc", domain: "people.inc" },
      { seller_id: "4", seller_type: "PUBLISHER", name: "Forbes", domain: "forbes.com" },
      { seller_id: "8", seller_type: "PUBLISHER", name: "SheKnows (PMC)", domain: "pmc.com" },
      { seller_id: "11", seller_type: "PUBLISHER", name: "We Heart It", domain: "weheartit.com" },
      { seller_id: "42", seller_type: "PUBLISHER", name: "The Knot Worldwide", domain: "theknotww.com" },
      { seller_id: "59", seller_type: "PUBLISHER", name: "Education.com", domain: "education.com" },
      { seller_id: "60", seller_type: "PUBLISHER", name: "WalMart", domain: "walmart.com" },
      { seller_id: "63", seller_type: "PUBLISHER", name: "Minute Media", domain: "minutemedia.com" },
      { seller_id: "81", seller_type: "PUBLISHER", name: "Conde Nast", domain: "condenast.com" },
      { seller_id: "89", seller_type: "PUBLISHER", name: "Issuu", domain: "issuu.com" },
      { seller_id: "95", seller_type: "PUBLISHER", name: "Daily Beast", domain: "thedailybeast.com" },
      { seller_id: "97", seller_type: "PUBLISHER", name: "Ziff Davis", domain: "ziffdavis.com" },
      { seller_id: "108", seller_type: "PUBLISHER", name: "Hypebeast", domain: "hypebeast.com" },
      { seller_id: "169", seller_type: "PUBLISHER", name: "Apartment Therapy", domain: "apartmenttherapy.com" },
      { seller_id: "241", seller_type: "PUBLISHER", name: "Bustle (BDG)", domain: "bdg.com" },
      { seller_id: "248", seller_type: "PUBLISHER", name: "Turner (WBD)", domain: "wbd.com" },
      { seller_id: "307", seller_type: "PUBLISHER", name: "Internet Brands", domain: "internetbrands.com" },
      { seller_id: "335", seller_type: "PUBLISHER", name: "The Slate Group", domain: "slate.com" },
      { seller_id: "9267", name: "Sparteo", seller_type: "BOTH", is_passthrough: 0, domain: "sparteo.com" },
    ],
  }),

  'smaato.com': JSON.stringify({
    contact_email: "support@smaato.com",
    version: "1.0",
    sellers: [
      { seller_id: "1100059450", name: "Aniview - oRTB", domain: "aniview.com", seller_type: "INTERMEDIARY" },
    ],
  }),

  'iion.io': JSON.stringify({
    contact_email: "info@iion.io",
    version: "1.0",
    sellers: [
      { seller_id: "12561", name: "Aniview", domain: "aniview.com", seller_type: "INTERMEDIARY" },
    ],
  }),

  'loopme.com': JSON.stringify({
    contact_email: "support@loopme.com",
    version: "1.0",
    sellers: [
      { seller_id: "11468", name: "The Smile Wanted Group", seller_type: "INTERMEDIARY", is_passthrough: 0, domain: "smilewanted.com" },
    ],
  }),

  'openx.com': JSON.stringify({
    contact_email: "ops@openx.com",
    version: "1.0",
    sellers: [
      { seller_id: "537121234", name: "1&1 Mail & Media GmbH", domain: "1und1.de", seller_type: "PUBLISHER" },
      { seller_id: "537137316", name: "4Tests.com, LLC", domain: "4tests.com", seller_type: "PUBLISHER" },
      { seller_id: "539938221", name: "Actindi Inc.", domain: "actindi.com", seller_type: "PUBLISHER" },
      { seller_id: "540182812", name: "Action Gaming, Inc.", domain: "videopoker.com", seller_type: "PUBLISHER" },
      { seller_id: "539425800", name: "Aleteia USA, Inc.", domain: "aleteia.org", seller_type: "PUBLISHER" },
      { seller_id: "537135500", name: "American Media Inc.", domain: "americanmediainc.com", seller_type: "PUBLISHER" },
      { seller_id: "537121540", name: "Aranzulla Srl", domain: "aranzulla.it", seller_type: "PUBLISHER" },
      { seller_id: "539338782", name: "Ask.fm Europe Limited", domain: "ask.fm", seller_type: "PUBLISHER" },
      { seller_id: "537151502", name: "The Associated Press, Inc.", domain: "apnews.com", seller_type: "PUBLISHER" },
      { seller_id: "538996369", name: "Atwiki, Inc.", domain: "atwiki.jp", seller_type: "PUBLISHER" },
      { seller_id: "537147412", name: "Netmums Limited", domain: "aufeminin.com", seller_type: "PUBLISHER" },
      { seller_id: "540449248", name: "Auto Trader Limited", domain: "autotrader.co.uk", seller_type: "PUBLISHER" },
      { seller_id: "543860957", name: "Barstool Sports, Inc.", domain: "barstoolsports.com", seller_type: "PUBLISHER" },
      { seller_id: "541070806", name: "The Weather Company", domain: "weather.com", seller_type: "PUBLISHER" },
      { seller_id: "540222416", name: "BBC Studios", domain: "bbc.com", seller_type: "PUBLISHER" },
      { seller_id: "564146156", name: "ESPN Digital", domain: "espn.com", seller_type: "PUBLISHER" },
      { seller_id: "537108359", name: "The Washington Post", domain: "washingtonpost.com", seller_type: "PUBLISHER" },
      { seller_id: "540044265", seller_type: "INTERMEDIARY", name: "Index Exchange", domain: "indexexchange.com" },
      { seller_id: "541000524", seller_type: "INTERMEDIARY", name: "Magnite (Rubicon)", domain: "rubiconproject.com" },
      { seller_id: "540866936", seller_type: "INTERMEDIARY", name: "PubMatic Inc", domain: "pubmatic.com" },
      { seller_id: "540995530", seller_type: "INTERMEDIARY", name: "TripleLift", domain: "triplelift.com" },
      { seller_id: "541024568", seller_type: "BOTH", name: "33Across Inc", domain: "33across.com" },
      { seller_id: "541075891", seller_type: "BOTH", name: "GumGum Inc", domain: "gumgum.com" },
      { seller_id: "540953287", seller_type: "INTERMEDIARY", name: "Sovrn Holdings", domain: "sovrn.com", is_confidential: 1 },
    ],
  }),

  'flashb.id': JSON.stringify({
    contact_email: "contact@flashb.id",
    version: "1.0",
    sellers: [
      { seller_id: "c295d1a2-ea6d-54bb-b1b4-dd4b46eb1ed9", seller_type: "INTERMEDIARY", name: "Wooga GmbH", domain: "wooga.com" },
      { seller_id: "1e4d5c65-f281-407f-d100-e7d6c5b4a38e", seller_type: "BOTH", name: "Okast", domain: "okast.tv" },
    ],
  }),

  'trustedstack.com': JSON.stringify({
    contact_email: "info@trustedstack.com",
    version: "1.0",
    sellers: [
      { seller_id: "TS24FF16G", seller_type: "PUBLISHER", name: "Wooga GmbH", domain: "wooga.com" },
    ],
  }),

  'smilewanted.com': JSON.stringify({
    contact_email: "contact@smilewanted.com",
    version: "1.0",
    sellers: [
      { seller_id: "594", seller_type: "INTERMEDIARY", name: "Snack Media", domain: "snack-media.com" },
      { seller_id: "465", seller_type: "BOTH", name: "Reworld Media Connect", domain: "reworldmediaconnect.com" },
      { seller_id: "789", seller_type: "BOTH", name: "Adverline", domain: "theplacetobid.fr" },
    ],
  }),

  'seedtag.com': JSON.stringify({
    contact_email: "info@seedtag.com",
    version: "1.0",
    sellers: [
      { seller_id: "59a68018098cca0700348220", seller_type: "BOTH", name: "Moneytag", domain: "moneytag.fr" },
      { seller_id: "592d9043da6c6a0700bb0893", seller_type: "BOTH", name: "Difoosion SL", domain: "difoosion.com" },
      { seller_id: "61cad8a35ed0eb0800878c2a", seller_type: "BOTH", name: "Editorial Prensa Iberica", domain: "prensaiberica.es", is_confidential: 1 },
    ],
  }),

  'snack-media.com': JSON.stringify({
    contact_email: "info@snack-media.com",
    version: "1.0",
    sellers: [
      { seller_id: "SNM_4884", seller_type: "INTERMEDIARY", name: "VidCrunch", domain: "vidcrunch.com" },
      { seller_id: "SNM_4837", seller_type: "INTERMEDIARY", name: "Zmaticoo", domain: "zmaticoo.com" },
      { seller_id: "SNM_4780", seller_type: "INTERMEDIARY", name: "Radiance Media", domain: "radiancemedia.net" },
    ],
  }),

  'moneytag.fr': JSON.stringify({
    contact_email: "contact@moneytag.fr",
    version: "1.0",
    sellers: [
      { seller_id: "1037", seller_type: "BOTH", name: "BFMTV", domain: "bfmtv.com" },
      { seller_id: "1036", seller_type: "BOTH", name: "BFM Business", domain: "bfmbusiness.bfmtv.com" },
    ],
  }),

  'vidcrunch.com': JSON.stringify({
    contact_email: "info@vidcrunch.com",
    version: "1.0",
    sellers: [
      { seller_id: "6943b852c2908f6f8b006a0b", seller_type: "BOTH", name: "Netlink", domain: "qtcs.com.vn" },
      { seller_id: "6942a7f4943774e9320cc255", seller_type: "BOTH", name: "Udemy / DataBeat", domain: "udemy.com" },
    ],
  }),

  'zmaticoo.com': JSON.stringify({
    contact_email: "info@zmaticoo.com",
    version: "1.0",
    sellers: [
      { seller_id: "114688", seller_type: "INTERMEDIARY", name: "MicroAd", domain: "microad.co.jp" },
      { seller_id: "5135347", seller_type: "INTERMEDIARY", name: "IronSource", domain: "ironsrc.com" },
    ],
  }),

  'indexexchange.com': JSON.stringify({
    contact_email: "support@indexexchange.com",
    version: "1.0",
    sellers: [
      { seller_id: "182496", seller_type: "PUBLISHER", name: "CMI Marketing, Inc. d/b/a Raptive", domain: "cafemedia.com" },
      { seller_id: "183728", seller_type: "PUBLISHER", name: "Paramount", domain: "paramount.com" },
      { seller_id: "185796", seller_type: "PUBLISHER", name: "NBC Universal, Inc.", domain: "nbc.com" },
      { seller_id: "185406", seller_type: "PUBLISHER", name: "Guardian News and Media Limited", domain: "theguardian.com" },
      { seller_id: "184188", seller_type: "PUBLISHER", name: "Mediavine, Inc.", domain: "mediavine.com" },
      { seller_id: "183973", seller_type: "PUBLISHER", name: "Conde Nast", domain: "condenast.com" },
      { seller_id: "183960", seller_type: "PUBLISHER", name: "The Washington Post", domain: "washingtonpost.com" },
      { seller_id: "187614", seller_type: "PUBLISHER", name: "Hearst Magazines, Inc.", domain: "hearst.com" },
      { seller_id: "188607", seller_type: "PUBLISHER", name: "Telegraph Media Group Limited", domain: "telegraph.co.uk" },
      { seller_id: "193363", seller_type: "PUBLISHER", name: "Quora", domain: "quora.com" },
      { seller_id: "184011", seller_type: "PUBLISHER", name: "WikiHow", domain: "wikihow.com" },
      { seller_id: "211905", seller_type: "PUBLISHER", name: "Techcrunch Media LLC", domain: "techcrunch.com" },
      { seller_id: "198890", seller_type: "PUBLISHER", name: "Smart News Inc - Japan Global", domain: "smartnews.com" },
      { seller_id: "198316", seller_type: "PUBLISHER", name: "System1", domain: "system1.com" },
      { seller_id: "182970", seller_type: "PUBLISHER", name: "The Weather Company", domain: "weather.com" },
      { seller_id: "184803", seller_type: "PUBLISHER", name: "BBC Studios", domain: "bbc.com" },
      { seller_id: "192386", seller_type: "PUBLISHER", name: "ESPN Digital", domain: "espn.com" },
      { seller_id: "189855", seller_type: "INTERMEDIARY", name: "Unruly Group", domain: "unruly.co" },
      { seller_id: "190856", seller_type: "BOTH", name: "Teads", domain: "teads.com" },
      { seller_id: "191320", seller_type: "INTERMEDIARY", name: "Outbrain", domain: "outbrain.com" },
    ],
  }),

  '33across.com': JSON.stringify({
    contact_email: "info@33across.com",
    version: "1.0",
    sellers: [
      { seller_id: "0013300001hlFlwAAE", seller_type: "PUBLISHER", name: "CBS Interactive", domain: "cbsinteractive.com" },
      { seller_id: "0014000001MtKg4AAF", seller_type: "PUBLISHER", name: "IBTimes", domain: "ibtimes.com" },
      { seller_id: "0013300001efsPEAAY", seller_type: "PUBLISHER", name: "Valnet Inc", domain: "valnetinc.com" },
      { seller_id: "0014000001MtJITAA3", seller_type: "PUBLISHER", name: "Bonnier Corp", domain: "bonniercorp.com" },
      { seller_id: "0010b00001rsED2AAM", seller_type: "PUBLISHER", name: "DMG Media", domain: "dmgmedia.co.uk" },
      { seller_id: "0013300001gahNYAAY", seller_type: "PUBLISHER", name: "Covers.com", domain: "covers.com" },
      { seller_id: "0013300001gsnpDAAQ", seller_type: "PUBLISHER", name: "Zergnet", domain: "zergnet.com" },
      { seller_id: "0014000000xvEk3AAE", seller_type: "PUBLISHER", name: "Macworld UK", domain: "macworld.co.uk" },
      { seller_id: "0014000001RjKE3AAN", seller_type: "PUBLISHER", name: "VerticalScope Inc", domain: "verticalscope.com" },
      { seller_id: "0010b00001sghyoAAA", seller_type: "PUBLISHER", name: "National Review", domain: "nationalreview.com" },
      { seller_id: "0013300001rGvcpAAC", seller_type: "PUBLISHER", name: "Factinate", domain: "factinate.com" },
      { seller_id: "0010b00001rrqoVAAQ", seller_type: "PUBLISHER", name: "HistoryNet", domain: "historynet.com" },
      { seller_id: "0013300001kQj2HAAS", seller_type: "INTERMEDIARY", name: "Viewdeos", domain: "viewdeos.com" },
      { seller_id: "0013300001rMK9pAAG", seller_type: "BOTH", name: "AdYouLike", domain: "adyoulike.com" },
    ],
  }),

  'emxdigital.com': JSON.stringify({
    contact_email: "ops@emxdigital.com",
    version: "1.0",
    sellers: [
      { seller_id: "1523", seller_type: "PUBLISHER", name: "The Daily Beast", domain: "thedailybeast.com" },
      { seller_id: "1892", seller_type: "PUBLISHER", name: "Slate", domain: "slate.com" },
      { seller_id: "1456", seller_type: "PUBLISHER", name: "Business Insider", domain: "businessinsider.com" },
      { seller_id: "1678", seller_type: "PUBLISHER", name: "Mashable", domain: "mashable.com" },
      { seller_id: "2039", seller_type: "INTERMEDIARY", name: "Cadent", domain: "cadent.tv" },
      { seller_id: "1847", seller_type: "BOTH", name: "LoopMe", domain: "loopme.com" },
    ],
  }),

  'gumgum.com': JSON.stringify({
    contact_email: "support@gumgum.com",
    version: "1.0",
    sellers: [
      { seller_id: "1", seller_type: "PUBLISHER", name: "GumGum", domain: "gumgum.com" },
      { seller_id: "9534", seller_type: "PUBLISHER", name: "mediavine.com", domain: "mediavine.com" },
      { seller_id: "14114", seller_type: "PUBLISHER", name: "MobilityWare LLC", domain: "mobilityware.com" },
      { seller_id: "13736", seller_type: "PUBLISHER", name: "Lee Enterprises", domain: "lee.net" },
      { seller_id: "13797", seller_type: "PUBLISHER", name: "E.W. Scripps", domain: "scripps.com" },
      { seller_id: "12734", seller_type: "PUBLISHER", name: "Future Publishing UK", domain: "futureplc.com" },
      { seller_id: "12209", seller_type: "PUBLISHER", name: "Bustle.com", domain: "bustle.company" },
      { seller_id: "12222", seller_type: "PUBLISHER", name: "Paramount", domain: "paramount.com" },
      { seller_id: "14250", seller_type: "PUBLISHER", name: "Valnet Inc.", domain: "valnetinc.com" },
      { seller_id: "1335", seller_type: "PUBLISHER", name: "internetbrands.com", domain: "internetbrands.com" },
      { seller_id: "13792", seller_type: "PUBLISHER", name: "Nexstar Digital", domain: "nexstar.tv" },
      { seller_id: "11224", seller_type: "PUBLISHER", name: "PMC", domain: "pmc.com" },
      { seller_id: "12869", seller_type: "PUBLISHER", name: "Asahi", domain: "asahi.com" },
      { seller_id: "13111", seller_type: "PUBLISHER", name: "KADOKAWA", domain: "kadokawa.co.jp" },
      { seller_id: "13160", seller_type: "PUBLISHER", name: "UK Bauer Media", domain: "bauermedia.co.uk" },
      { seller_id: "GG_18452", seller_type: "INTERMEDIARY", name: "Inskin Media", domain: "inskinmedia.com" },
      { seller_id: "GG_19841", seller_type: "BOTH", name: "Seedtag", domain: "seedtag.com" },
    ],
  }),

  'sovrn.com': JSON.stringify({
    contact_email: "support@sovrn.com",
    version: "1.0",
    sellers: [
      { seller_id: "SOV_847291", seller_type: "INTERMEDIARY", name: "Rhythm One", domain: "rhythmone.com" },
      { seller_id: "SOV_932841", seller_type: "BOTH", name: "Kargo", domain: "kargo.com" },
    ],
  }),

  'criteo.com': JSON.stringify({
    contact_email: "support@criteo.com",
    version: "1.0",
    sellers: [
      { seller_id: "CQ37FW", seller_type: "PUBLISHER", name: "Hearst", domain: "hearst.com" },
      { seller_id: "KN42X5", seller_type: "PUBLISHER", name: "Bloomberg", domain: "bloomberg.com" },
      { seller_id: "QCHZVA", seller_type: "PUBLISHER", name: "NBA", domain: "nba.com" },
      { seller_id: "DB76CF", seller_type: "PUBLISHER", name: "Flickr (Ascendeum)", domain: "flickr.com" },
      { seller_id: "JWTIQ7", seller_type: "PUBLISHER", name: "Daily Dot (Ascendeum)", domain: "dailydot.com" },
      { seller_id: "ESN6RV", seller_type: "PUBLISHER", name: "The Chive (Ascendeum)", domain: "thechive.com" },
      { seller_id: "5QOPLT", seller_type: "PUBLISHER", name: "The Real Deal", domain: "therealdeal.com" },
      { seller_id: "F2X7ZB", seller_type: "PUBLISHER", name: "Detik", domain: "detik.com" },
      { seller_id: "VDZEUS", seller_type: "PUBLISHER", name: "Mothership", domain: "mothership.sg" },
      { seller_id: "U2V6AG", seller_type: "PUBLISHER", name: "GMA Network", domain: "gmanetwork.com" },
      { seller_id: "5YIC7N", seller_type: "INTERMEDIARY", name: "ShowHeroes", domain: "showheroes.com" },
      { seller_id: "FLBAK7", seller_type: "INTERMEDIARY", name: "Venatus", domain: "venatusmedia.com" },
    ],
  }),

  'taboola.com': JSON.stringify({
    contact_email: "support@taboola.com",
    version: "1.0",
    sellers: [
      { seller_id: "1511026", seller_type: "PUBLISHER", name: "Adnimation", domain: "adnimation.com" },
      { seller_id: "1552038", seller_type: "PUBLISHER", name: "Nexstar", domain: "nexstar.tv" },
      { seller_id: "1734531", seller_type: "PUBLISHER", name: "Gray TV", domain: "gray.tv" },
      { seller_id: "1540071", seller_type: "PUBLISHER", name: "FUNKE Digital GmbH", domain: "funkedigital.de" },
      { seller_id: "1531837", seller_type: "PUBLISHER", name: "IG - Internet Group", domain: "ig.com.br" },
      { seller_id: "1478139", seller_type: "PUBLISHER", name: "Hearst Netherlands (NL)", domain: "hearst.com" },
      { seller_id: "1745091", seller_type: "PUBLISHER", name: "NationalWorld", domain: "hucknalldispatch.co.uk" },
      { seller_id: "1783872", seller_type: "PUBLISHER", name: "Carpenter Media Group", domain: "carpentermediagroup.com" },
      { seller_id: "1010951", seller_type: "PUBLISHER", name: "Gannett Co., Inc.", domain: "postcrescent.com" },
      { seller_id: "1470805", seller_type: "PUBLISHER", name: "Gray Media Group, Inc.", domain: "gray.tv" },
      { seller_id: "TAB_INT_001", seller_type: "INTERMEDIARY", name: "Outbrain", domain: "outbrain.com" },
    ],
  }),

  'outbrain.com': JSON.stringify({
    contact_email: "support@outbrain.com",
    version: "1.0",
    sellers: [
      { seller_id: "OB_89231", seller_type: "PUBLISHER", name: "Time Inc", domain: "time.com" },
      { seller_id: "OB_92847", seller_type: "PUBLISHER", name: "People Magazine", domain: "people.com" },
      { seller_id: "OB_94521", seller_type: "PUBLISHER", name: "Sports Illustrated", domain: "si.com" },
      { seller_id: "OB_99123", seller_type: "INTERMEDIARY", name: "Nativo", domain: "nativo.com" },
    ],
  }),

  'teads.com': JSON.stringify({
    contact_email: "support@teads.com",
    version: "1.0",
    sellers: [
      { seller_id: "TD_4521", seller_type: "PUBLISHER", name: "Reuters", domain: "reuters.com" },
      { seller_id: "TD_4892", seller_type: "PUBLISHER", name: "Bloomberg", domain: "bloomberg.com" },
      { seller_id: "TD_5123", seller_type: "INTERMEDIARY", name: "Smart AdServer", domain: "smartadserver.com" },
    ],
  }),

  'viewdeos.com': JSON.stringify({
    contact_email: "info@viewdeos.com",
    version: "1.0",
    sellers: [
      { seller_id: "VD_1234", seller_type: "PUBLISHER", name: "IGN Entertainment", domain: "ign.com" },
      { seller_id: "VD_1456", seller_type: "PUBLISHER", name: "GameSpot", domain: "gamespot.com" },
      { seller_id: "VD_1789", seller_type: "INTERMEDIARY", name: "Venatus", domain: "venatus.com" },
    ],
  }),

  'adyoulike.com': JSON.stringify({
    contact_email: "info@adyoulike.com",
    version: "1.0",
    sellers: [
      { seller_id: "AYL_892", seller_type: "PUBLISHER", name: "The Guardian", domain: "theguardian.com" },
      { seller_id: "AYL_923", seller_type: "PUBLISHER", name: "The Independent", domain: "independent.co.uk" },
      { seller_id: "AYL_999", seller_type: "INTERMEDIARY", name: "Content Exchange", domain: "contentexchange.me" },
    ],
  }),

  'nativo.com': JSON.stringify({
    contact_email: "info@nativo.com",
    version: "1.0",
    sellers: [
      { seller_id: "NTV_5621", seller_type: "PUBLISHER", name: "MarketWatch", domain: "marketwatch.com" },
      { seller_id: "NTV_5892", seller_type: "PUBLISHER", name: "Barrons", domain: "barrons.com" },
      { seller_id: "NTV_6123", seller_type: "INTERMEDIARY", name: "Rev Content", domain: "revcontent.com" },
    ],
  }),

  'venatus.com': JSON.stringify({
    contact_email: "info@venatus.com",
    version: "1.0",
    sellers: [
      { seller_id: "VEN_4521", seller_type: "PUBLISHER", name: "PC Gamer", domain: "pcgamer.com" },
      { seller_id: "VEN_4678", seller_type: "PUBLISHER", name: "Rock Paper Shotgun", domain: "rockpapershotgun.com" },
      { seller_id: "VEN_5012", seller_type: "INTERMEDIARY", name: "Playwire", domain: "playwire.com" },
    ],
  }),

  'revcontent.com': JSON.stringify({
    contact_email: "support@revcontent.com",
    version: "1.0",
    sellers: [
      { seller_id: "RC_7821", seller_type: "PUBLISHER", name: "Daily Mail", domain: "dailymail.co.uk" },
      { seller_id: "RC_7934", seller_type: "PUBLISHER", name: "Metro UK", domain: "metro.co.uk" },
    ],
  }),

  'playwire.com': JSON.stringify({
    contact_email: "info@playwire.com",
    version: "1.0",
    sellers: [
      { seller_id: "PW_8923", seller_type: "PUBLISHER", name: "Destructoid", domain: "destructoid.com" },
      { seller_id: "PW_8956", seller_type: "PUBLISHER", name: "The Escapist", domain: "escapistmagazine.com" },
    ],
  }),
};

/** Domains that should return 404 (no sellers.json available) */
export const UNAVAILABLE_DOMAINS = new Set([
  'google.com',
  'playstream.media',
  'auth.inc',
]);
