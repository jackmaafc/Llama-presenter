import type { BibleTranslation } from './bible';

export interface SeedBibleFile {
  filename: string;
  data: BibleTranslation;
}

const SEED_TIMESTAMP = '2026-01-01T00:00:00.000Z';

const KJV_SAMPLE: BibleTranslation = {
  id: 'kjv-sample',
  name: 'KJV Starter Sample (Public Domain 1769)',
  abbreviation: 'KJV',
  language: 'en',
  licenceType: 'public-domain',
  licenceNote:
    'King James Version (1769 Standardized Text) — Public Domain. Starter sample containing selected passages only; import a full Zefania/OSIS/OpenSong/USFM Bible file to access all 66 books.',
  licenceConfirmed: true,
  sourceFormat: 'json',
  description:
    'Starter sample of beloved passages (Gen 1, Ps 23, Prov 3, Isa 40, Matt 5, John 1 & 3, Rom 2 & 8, 1 Cor 13, Phil 4, Rev 21). Import a full Bible file to browse all chapters.',
  isSample: true,
  importedAt: SEED_TIMESTAMP,
  books: [
    {
      code: 'GEN',
      name: 'Genesis',
      chapters: {
        '1': {
          '1': 'In the beginning God created the heaven and the earth.',
          '2': 'And the earth was without form, and void; and darkness was upon the face of the deep. And the Spirit of God moved upon the face of the waters.',
          '3': 'And God said, Let there be light: and there was light.',
          '4': 'And God saw the light, that it was good: and God divided the light from the darkness.',
          '5': 'And God called the light Day, and the darkness he called Night. And the evening and the morning were the first day.',
        },
      },
    },
    {
      code: 'PSA',
      name: 'Psalms',
      chapters: {
        '23': {
          '1': 'The LORD is my shepherd; I shall not want.',
          '2': 'He maketh me to lie down in green pastures: he leadeth me beside the still waters.',
          '3': 'He restoreth my soul: he leadeth me in the paths of righteousness for his name’s sake.',
          '4': 'Yea, though I walk through the valley of the shadow of death, I will fear no evil: for thou art with me; thy rod and thy staff they comfort me.',
          '5': 'Thou preparest a table before me in the presence of mine enemies: thou anointest my head with oil; my cup runneth over.',
          '6': 'Surely goodness and mercy shall follow me all the days of my life: and I will dwell in the house of the LORD for ever.',
        },
      },
    },
    {
      code: 'PRO',
      name: 'Proverbs',
      chapters: {
        '3': {
          '5': 'Trust in the LORD with all thine heart; and lean not unto thine own understanding.',
          '6': 'In all thy ways acknowledge him, and he shall direct thy paths.',
        },
      },
    },
    {
      code: 'ISA',
      name: 'Isaiah',
      chapters: {
        '40': {
          '28': 'Hast thou not known? hast thou not heard, that the everlasting God, the LORD, the Creator of the ends of the earth, fainteth not, neither is weary? there is no searching of his understanding.',
          '29': 'He giveth power to the faint; and to them that have no might he increaseth strength.',
          '30': 'Even the youths shall faint and be weary, and the young men shall utterly fall:',
          '31': 'But they that wait upon the LORD shall renew their strength; they shall mount up with wings as eagles; they shall run, and not be weary; and they shall walk, and not faint.',
        },
      },
    },
    {
      code: 'MAT',
      name: 'Matthew',
      chapters: {
        '5': {
          '1': 'And seeing the multitudes, he went up into a mountain: and when he was set, his disciples came unto him:',
          '2': 'And he opened his mouth, and taught them, saying,',
          '3': 'Blessed are the poor in spirit: for theirs is the kingdom of heaven.',
          '4': 'Blessed are they that mourn: for they shall be comforted.',
          '5': 'Blessed are the meek: for they shall inherit the earth.',
          '6': 'Blessed are they which do hunger and thirst after righteousness: for they shall be filled.',
          '7': 'Blessed are the merciful: for they shall obtain mercy.',
          '8': 'Blessed are the pure in heart: for they shall see God.',
          '9': 'Blessed are the peacemakers: for they shall be called the children of God.',
          '10': 'Blessed are they which are persecuted for righteousness’ sake: for theirs is the kingdom of heaven.',
          '11': 'Blessed are ye, when men shall revile you, and persecute you, and shall say all manner of evil against you falsely, for my sake.',
          '12': 'Rejoice, and be exceeding glad: for great is your reward in heaven: for so persecuted they the prophets which were before you.',
        },
      },
    },
    {
      code: 'JHN',
      name: 'John',
      chapters: {
        '1': {
          '1': 'In the beginning was the Word, and the Word was with God, and the Word was God.',
          '2': 'The same was in the beginning with God.',
          '3': 'All things were made by him; and without him was not any thing made that was made.',
          '4': 'In him was life; and the life was the light of men.',
          '5': 'And the light shineth in darkness; and the darkness comprehended it not.',
        },
        '3': {
          '16': 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.',
          '17': 'For God sent not his Son into the world to condemn the world; but that the world through him might be saved.',
          '18': 'He that believeth on him is not condemned: but he that believeth not is condemned already, because he hath not believed in the name of the only begotten Son of God.',
        },
      },
    },
    {
      code: 'ROM',
      name: 'Romans',
      chapters: {
        '2': {
          '11': 'For there is no respect of persons with God.',
          '12': 'For as many as have sinned without law shall also perish without law: and as many as have sinned in the law shall be judged by the law;',
          '13': '(For not the hearers of the law are just before God, but the doers of the law shall be justified.',
          '14': 'For when the Gentiles, which have not the law, do by nature the things contained in the law, these, having not the law, are a law unto themselves:',
          '15': 'Which shew the work of the law written in their hearts, their conscience also bearing witness, and their thoughts the mean while accusing or else excusing one another;)',
        },
        '8': {
          '28': 'And we know that all things work together for good to them that love God, to them who are the called according to his purpose.',
          '29': 'For whom he did foreknow, he also did predestinate to be conformed to the image of his Son, that he might be the firstborn among many brethren.',
          '30': 'Moreover whom he did predestinate, them he also called: and whom he did call, them he also justified: and whom he did justify, them he also glorified.',
          '31': 'What shall we then say to these things? If God be for us, who can be against us?',
          '32': 'He that spared not his own Son, but delivered him up for us all, how shall he not with him also freely give us all things?',
          '33': 'Who shall lay any thing to the charge of God’s elect? It is God that justifieth.',
          '34': 'Who is he that condemneth? It is Christ that died, yea rather, that is risen again, who is even at the right hand of God, who also maketh intercession for us.',
          '35': 'Who shall separate us from the love of Christ? shall tribulation, or distress, or persecution, or famine, or nakedness, or peril, or sword?',
          '36': 'As it is written, For thy sake we are killed all the day long; we are accounted as sheep for the slaughter.',
          '37': 'Nay, in all these things we are more than conquerors through him that loved us.',
          '38': 'For I am persuaded, that neither death, nor life, nor angels, nor principalities, nor powers, nor things present, nor things to come,',
          '39': 'Nor height, nor depth, nor any other creature, shall be able to separate us from the love of God, which is in Christ Jesus our Lord.',
        },
      },
    },
    {
      code: '1CO',
      name: '1 Corinthians',
      chapters: {
        '13': {
          '4': 'Charity suffereth long, and is kind; charity envieth not; charity vaunteth not itself, is not puffed up,',
          '5': 'Doth not behave itself unseemly, seeketh not her own, is not easily provoked, thinketh no evil;',
          '6': 'Rejoiceth not in iniquity, but rejoiceth in the truth;',
          '7': 'Beareth all things, believeth all things, hopeth all things, endureth all things.',
          '8': 'Charity never faileth: but whether there be prophecies, they shall fail; whether there be tongues, they shall cease; whether there be knowledge, it shall vanish away.',
        },
      },
    },
    {
      code: 'PHP',
      name: 'Philippians',
      chapters: {
        '4': {
          '6': 'Be careful for nothing; but in every thing by prayer and supplication with thanksgiving let your requests be made known unto God.',
          '7': 'And the peace of God, which passeth all understanding, shall keep your hearts and minds through Christ Jesus.',
          '8': 'Finally, brethren, whatsoever things are true, whatsoever things are honest, whatsoever things are just, whatsoever things are pure, whatsoever things are lovely, whatsoever things are of good report; if there be any virtue, and if there be any praise, think on these things.',
        },
      },
    },
    {
      code: 'REV',
      name: 'Revelation',
      chapters: {
        '21': {
          '3': 'And I heard a great voice out of heaven saying, Behold, the tabernacle of God is with men, and he will dwell with them, and they shall be his people, and God himself shall be with them, and be their God.',
          '4': 'And God shall wipe away all tears from their eyes; and there shall be no more death, neither sorrow, nor crying, neither shall there be any more pain: for the former things are passed away.',
        },
      },
    },
  ],
};

const TA_SAMPLE: BibleTranslation = {
  id: 'ta-sample',
  name: 'Tamil Sample Snippet (John 3:16 & Ps 23:1)',
  abbreviation: 'TA-S',
  language: 'ta',
  licenceType: 'public-domain',
  licenceNote:
    'Public-domain starter snippet (Tamil OV tradition — John 3:16 & Psalm 23:1 only). Import a full open-licence USFM/XML Tamil Bible to add all chapters.',
  licenceConfirmed: true,
  sourceFormat: 'json',
  description: 'Sample Snippet — Import a full open-licence USFM/XML Bible to add all chapters.',
  isSample: true,
  importedAt: SEED_TIMESTAMP,
  books: [
    {
      code: 'PSA',
      name: 'Psalms',
      chapters: {
        '23': {
          '1': 'கர்த்தர் என் மேய்ப்பராயிருக்கிறார்; நான் தாழ்ச்சியடையேன்.',
        },
      },
    },
    {
      code: 'JHN',
      name: 'John',
      chapters: {
        '3': {
          '16': 'தேவன், தம்முடைய ஒரேபேறான குமாரனை விசுவாசிக்கிறவன் எவனோ அவன் கெட்டுப்போகாமல் நித்தியஜீவனை அடையும்படிக்கு, அவரைத் தந்தருளி, இவ்வளவாய் உலகத்தில் அன்புகூர்ந்தார்.',
        },
      },
    },
  ],
};

const ML_SAMPLE: BibleTranslation = {
  id: 'ml-sample',
  name: 'Malayalam Sample Snippet (John 3:16 & Ps 23:1)',
  abbreviation: 'ML-S',
  language: 'ml',
  licenceType: 'public-domain',
  licenceNote:
    'Public-domain starter snippet (Malayalam OV tradition — John 3:16 & Psalm 23:1 only). Import a full open-licence USFM/XML Malayalam Bible to add all chapters.',
  licenceConfirmed: true,
  sourceFormat: 'json',
  description: 'Sample Snippet — Import a full open-licence USFM/XML Bible to add all chapters.',
  isSample: true,
  importedAt: SEED_TIMESTAMP,
  books: [
    {
      code: 'PSA',
      name: 'Psalms',
      chapters: {
        '23': {
          '1': 'യഹോവ എന്റെ ഇടയനാകുന്നു; എനിക്ക് മുട്ടുണ്ടാകയില്ല.',
        },
      },
    },
    {
      code: 'JHN',
      name: 'John',
      chapters: {
        '3': {
          '16': 'തന്റെ ഏകജാതനായ പുത്രനിൽ വിശ്വസിക്കുന്ന ഏവനും നശിച്ചുപോകാതെ നിത്യജീവൻ പ്രാപിക്കേണ്ടതിന് ദൈവം അവനെ നൽകുവാൻ തക്കവണ്ണം ലോകത്തെ സ്നേഹിച്ചു.',
        },
      },
    },
  ],
};

const HI_SAMPLE: BibleTranslation = {
  id: 'hi-sample',
  name: 'Hindi Sample Snippet (John 3:16 & Ps 23:1)',
  abbreviation: 'HI-S',
  language: 'hi',
  licenceType: 'public-domain',
  licenceNote:
    'Public-domain starter snippet (Hindi OV tradition — John 3:16 & Psalm 23:1 only). Import a full open-licence USFM/XML Hindi Bible to add all chapters.',
  licenceConfirmed: true,
  sourceFormat: 'json',
  description: 'Sample Snippet — Import a full open-licence USFM/XML Bible to add all chapters.',
  isSample: true,
  importedAt: SEED_TIMESTAMP,
  books: [
    {
      code: 'PSA',
      name: 'Psalms',
      chapters: {
        '23': {
          '1': 'यहोवा मेरा चरवाहा है; मुझे कुछ घटी न होगी।',
        },
      },
    },
    {
      code: 'JHN',
      name: 'John',
      chapters: {
        '3': {
          '16': 'क्योंकि परमेश्वर ने जगत से ऐसा प्रेम रखा कि उसने अपना एकलौता पुत्र दे दिया, ताकि जो कोई उस पर विश्वास करे, वह नष्ट न हो, परन्तु अनन्त जीवन पाए।',
        },
      },
    },
  ],
};

export const SEED_BIBLES: SeedBibleFile[] = [
  { filename: 'kjv-sample.json', data: KJV_SAMPLE },
  { filename: 'ta-sample.json', data: TA_SAMPLE },
  { filename: 'ml-sample.json', data: ML_SAMPLE },
  { filename: 'hi-sample.json', data: HI_SAMPLE },
];
