/**
 * 4 public-domain starter hymns seeded into `songs/` on first run only (when empty).
 * Includes genuine multilingual UTF-8 lines in Tamil (ta), Malayalam (ml), and Hindi (hi)
 * linked directly to the exact same fixed section IDs (v1, c1, etc.).
 */
export interface SeedSongFile {
  filename: string;
  content: string;
}

export const SEED_SONGS: SeedSongFile[] = [
  {
    filename: 'amazing-grace.cho',
    content: `{title: Amazing Grace}
{x_alt_title: அதிசய கிருபை}
{x_alt_title: അത്ഭുത കൃപ}
{x_alt_title: अद्भुत अनुग्रह}
{artist: John Newton (1779)}
{copyright: Public Domain}
{key: G}
{tempo: 72}
{x_section_order: v1 v2 v3 v4}
{x_notes: Multilingual starter hymn with English, Tamil, Malayalam, and Hindi linked to fixed section IDs.}

{start_of_verse: id=v1 label="Verse 1"}
A[G]mazing grace how [C]sweet the [G]sound
That saved a wretch like [D]me
I [G]once was lost but [C]now am [G]found
Was blind but [D]now I [G]see
{end_of_verse}

{start_of_verse: id=v1 lang=ta label="Verse 1"}
அதிசய கிருபை எவ்வளவு இனிமை
என்னைப் போல் பாவியை மீட்டதே
காணாமல் போனேன் இப்போது கண்டேன்
குருடனாய் இருந்தேன் இப்போது பார்க்கிறேன்
{end_of_verse}

{start_of_verse: id=v1 lang=ml label="Verse 1"}
അത്ഭുത കൃപ എത്ര മധുരം
എന്നെപ്പോലുള്ള പാപിയെ രക്ഷിച്ചു
ഞാൻ നഷ്ടപ്പെട്ടിരുന്നു ഇപ്പോൾ കണ്ടെത്തി
അന്ധനായിരുന്നു ഇപ്പോൾ കാണുന്നു
{end_of_verse}

{start_of_verse: id=v1 lang=hi label="Verse 1"}
अद्भुत अनुग्रह कितना मधुर है
जिसने मुझ जैसे पापी को बचाया
मैं खो गया था पर अब मिल गया हूँ
अंधा था पर अब देख सकता हूँ
{end_of_verse}

{start_of_verse: id=v2 label="Verse 2"}
'Twas [G]grace that taught my [C]heart to [G]fear
And grace my fears re[D]lieved
How [G]precious did that [C]grace ap[G]pear
The hour I [D]first be[G]lieved
{end_of_verse}

{start_of_verse: id=v2 lang=ta label="Verse 2"}
கிருபை என் இதயத்திற்கு பயத்தைக் கற்றுத் தந்தது
அதே கிருபை என் பயத்தைப் போக்கியது
நான் முதன்முதலில் விசுவாசித்த நேரத்தில்
அந்தக் கிருபை எவ்வளவு விலையேறப்பெற்றது
{end_of_verse}

{start_of_verse: id=v2 lang=ml label="Verse 2"}
കൃപ എന്റെ ഹൃദയത്തെ ഭയം പഠിപ്പിച്ചു
കൃപ തന്നെ എന്റെ ഭയം നീക്കി
ഞാൻ ആദ്യം വിശ്വസിച്ച ആ മണിക്കൂറിൽ
ആ കൃപ എത്ര വിലയേറിയതായി തോന്നി
{end_of_verse}

{start_of_verse: id=v2 lang=hi label="Verse 2"}
अनुग्रह ने मेरे मन को भय सिखाया
और उसी ने मेरा भय दूर किया
जब मैंने पहली बार विश्वास किया
वह अनुग्रह कितना अनमोल लगा
{end_of_verse}

{start_of_verse: id=v3 label="Verse 3"}
Through [G]many dangers [C]toils and [G]snares
I have already [D]come
'Tis [G]grace hath brought me [C]safe thus [G]far
And grace will [D]lead me [G]home
{end_of_verse}

{start_of_verse: id=v3 lang=ta label="Verse 3"}
பல ஆபத்துகள் உழைப்புகள் கண்ணிகள் வழியாக
நான் இதுவரை கடந்து வந்துவிட்டேன்
கிருபையே என்னைப் பாதுகாப்பாக நடத்தியது
அந்தக் கிருபையே என்னை வீட்டுக்கு அழைத்துச் செல்லும்
{end_of_verse}

{start_of_verse: id=v3 lang=ml label="Verse 3"}
പല അപകടങ്ങളും പ്രയാസങ്ങളും കടന്ന്
ഞാൻ ഇതുവരെ എത്തിക്കഴിഞ്ഞു
കൃപയാണ് എന്നെ സുരക്ഷിതമായി നടത്തിയത്
കൃപ എന്നെ വീട്ടിലേക്ക് നയിക്കും
{end_of_verse}

{start_of_verse: id=v3 lang=hi label="Verse 3"}
अनेक खतरों और कठिनाइयों से होकर
मैं अब तक यहाँ आ पहुँचा हूँ
अनुग्रह ने मुझे सुरक्षित संभाला है
और वही मुझे घर ले जाएगा
{end_of_verse}

{start_of_verse: id=v4 label="Verse 4"}
When [G]we've been there ten [C]thousand [G]years
Bright shining as the [D]sun
We've [G]no less days to [C]sing God's [G]praise
Than when we [D]first be[G]gun
{end_of_verse}

{start_of_verse: id=v4 lang=ta label="Verse 4"}
பல்லாயிரம் ஆண்டுகள் அங்கே இருந்தாலும்
சூரியனைப் போல் பிரகாசமாய் ஒளிர்வோம்
தேவனைத் துதிக்க நம் நாட்கள் குறையாது
நாம் முதன்முதலில் தொடங்கியது போலவே
{end_of_verse}

{start_of_verse: id=v4 lang=ml label="Verse 4"}
പതിനായിരം വർഷങ്ങൾ അവിടെ കഴിഞ്ഞാലും
സൂര്യനെപ്പോലെ പ്രകാശിച്ചുകൊണ്ടിരിക്കും
ദൈവത്തെ സ്തുതിക്കാൻ കുറവില്ലാത്ത ദിനങ്ങൾ
നാം ആദ്യം തുടങ്ങിയതുപോലെ തന്നെയുണ്ടാകും
{end_of_verse}

{start_of_verse: id=v4 lang=hi label="Verse 4"}
जब हम वहाँ दस हजार साल रहेंगे
सूर्य के समान चमकते हुए
प्रभु की स्तुति गाने के दिन कम न होंगे
जितने पहले दिन में थे
{end_of_verse}
`,
  },
  {
    filename: 'be-thou-my-vision.cho',
    content: `{title: Be Thou My Vision}
{x_alt_title: Slane}
{artist: Traditional Irish Hymn}
{copyright: Public Domain}
{key: D}
{tempo: 96}
{x_section_order: v1 v2 v3 v4}
{x_notes: Traditional 3/4 time; keep steady acoustic pulse.}

{start_of_verse: id=v1 label="Verse 1"}
Be Thou my [D]Vision O [G]Lord of my [D]heart
Naught be all [A]else to me save that Thou [D]art
Thou my best [G]thought by [D]day or by [A]night
[D]Waking or [G]sleeping Thy [D]presence my [D]light
{end_of_verse}

{start_of_verse: id=v2 label="Verse 2"}
Be Thou my [D]Wisdom and [G]Thou my true [D]Word
I ever [A]with Thee and Thou with me [D]Lord
Thou my great [G]Father and [D]I Thy true [A]son
[D]Thou in me [G]dwelling and [D]I with Thee [D]one
{end_of_verse}

{start_of_verse: id=v3 label="Verse 3"}
Riches I [D]heed not nor [G]man's empty [D]praise
Thou mine in[A]heritance now and al[D]ways
Thou and Thou [G]only first [D]in my [A]heart
[D]High King of [G]Heaven my [D]Treasure Thou [D]art
{end_of_verse}

{start_of_verse: id=v4 label="Verse 4"}
High King of [D]Heaven my [G]victory [D]won
May I reach [A]Heaven's joys O bright Heaven's [D]Sun
Heart of my [G]own heart what[D]ever be[A]fall
[D]Still be my [G]Vision O [D]Ruler of [D]all
{end_of_verse}
`,
  },
  {
    filename: 'doxology.cho',
    content: `{title: Doxology}
{x_alt_title: Praise God from Whom All Blessings Flow}
{x_alt_title: Old Hundredth}
{artist: Thomas Ken (1674)}
{copyright: Public Domain}
{key: G}
{tempo: 76}
{x_section_order: v1 c1}
{x_notes: Great closing response. Hold final Amen.}

{start_of_verse: id=v1 label="Verse 1"}
[G]Praise God from [D]whom all [Em]blessings [D]flow
[G]Praise Him all [Em]creatures [C]here be[D]low
[Em]Praise Him a[D]bove ye [G]heav'nly [C]host
[G]Praise Father [Em]Son and [D]Holy [G]Ghost
{end_of_verse}

{start_of_chorus: id=c1 label="Tag"}
[C]A[G]men
{end_of_chorus}
`,
  },
  {
    filename: 'holy-holy-holy.cho',
    content: `{title: Holy, Holy, Holy}
{x_alt_title: Nicaea}
{artist: Reginald Heber (1826)}
{copyright: Public Domain}
{key: C}
{tempo: 88}
{x_section_order: v1 v2 v3 v4}
{x_notes: Classic opening call-to-worship hymn.}

{start_of_verse: id=v1 label="Verse 1"}
[C]Holy [Am]holy [G]holy [C]Lord [F]God Al[C]mighty
[G]Early in the [C]morning our [G]song shall [D]rise to [G]Thee
[C]Holy [Am]holy [G]holy [C]merciful and [F]mighty
[Am]God in three [F]Persons [G]blessed Trini[C]ty
{end_of_verse}

{start_of_verse: id=v2 label="Verse 2"}
[C]Holy [Am]holy [G]holy [C]all the [F]saints a[C]dore Thee
[G]Casting down their [C]golden crowns a[G]round the [D]glassy [G]sea
[C]Cherubim and [Am]seraphim [G]falling [C]down be[F]fore Thee
[Am]Which wert and [F]art and [G]evermore shalt [C]be
{end_of_verse}

{start_of_verse: id=v3 label="Verse 3"}
[C]Holy [Am]holy [G]holy [C]though the [F]darkness [C]hide Thee
[G]Though the eye of [C]sinful man Thy [G]glory [D]may not [G]see
[C]Only Thou art [Am]holy there is [G]none be[C]side [F]Thee
[Am]Perfect in [F]power in [G]love and puri[C]ty
{end_of_verse}

{start_of_verse: id=v4 label="Verse 4"}
[C]Holy [Am]holy [G]holy [C]Lord [F]God Al[C]mighty
[G]All Thy works shall [C]praise Thy name in [G]earth and [D]sky and [G]sea
[C]Holy [Am]holy [G]holy [C]merciful and [F]mighty
[Am]God in three [F]Persons [G]blessed Trini[C]ty
{end_of_verse}
`,
  },
];
