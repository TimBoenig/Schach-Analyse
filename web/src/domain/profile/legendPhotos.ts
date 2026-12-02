// Portraits of the famous players in the report ("Wer spielt wie du?").
// Every picture comes from Wikimedia Commons under a free licence; the files
// in public/legends/ are square crops scaled to 160 px. The licences that ask
// for it (CC BY, CC BY-SA) need the author and licence named next to the
// picture and on the licences page, which is what this list is for.

export interface LegendPhoto {
  /** Commons file name (without "File:"). */
  file: string;
  /** Null when the photographer is unknown. */
  author: string | null;
  /** Licence short name; "PD" = public domain. */
  license: string;
  /** Licence deed; null for public-domain pictures. */
  licenseUrl: string | null;
}

const BY_SA_2 = "https://creativecommons.org/licenses/by-sa/2.0/";
const BY_SA_3 = "https://creativecommons.org/licenses/by-sa/3.0/";
const CC0 = "https://creativecommons.org/publicdomain/zero/1.0/";

export const LEGEND_PHOTOS: Record<string, LegendPhoto> = {
  tal: { file: "Mikhail_Tal_1962.jpg", author: "Harry Pot / Anefo", license: "CC BY-SA 3.0 NL", licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/nl/" },
  kasparov: { file: "Garri_Kasparow_(18776605665)_(cropped)_2.jpg", author: "Fryta 73", license: "CC BY-SA 2.0", licenseUrl: BY_SA_2 },
  fischer: { file: "Bobby_Fischer_1972.jpg", author: "Bert Verhoeff / Anefo", license: "CC0", licenseUrl: CC0 },
  carlsen: { file: "MagnusCarlsen24_(3x4_cropped,_higher_brilliance).jpg", author: "Stefan64", license: "CC BY-SA 3.0", licenseUrl: BY_SA_3 },
  capablanca: { file: "José_Raúl_Capablanca_1931.jpg", author: "Keystone-France", license: "PD", licenseUrl: null },
  karpov: { file: "Anatoly_Karpov_2017_april.jpg", author: "Veni Markovski", license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/" },
  petrosian: { file: "Petrosian_1962_(cropped).jpg", author: "Harry Pot / Anefo", license: "CC0", licenseUrl: CC0 },
  nakamura: { file: "Hikaru_Nakamura_at_the_2026_Naroditsky_Memorial_Rapid_and_Blitz_(v2).jpg", author: "ChessKelly", license: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/" },
  firouzja: { file: "Alireza_Firouzja_in_2024_(cropped_v2).jpg", author: "Frans Peeters", license: "CC BY-SA 2.0", licenseUrl: BY_SA_2 },
  kramnik: { file: "Vladimir_Kramnik_2,_Candidates_Tournament_2018.jpg", author: "Vladimir Barskij", license: "CC BY-SA 3.0", licenseUrl: BY_SA_3 },
  anand: { file: "Viswanathan_Anand_(2016)_(cropped).jpeg", author: "Wolfgang Jekel", license: "CC BY 2.0", licenseUrl: "https://creativecommons.org/licenses/by/2.0/" },
  morphy: { file: "PaulCharlesMorphy.jpg", author: null, license: "PD", licenseUrl: null },
  polgar: { file: "Judit_Polgár_2013.jpg", author: "Przemysław Jahr", license: "CC BY-SA 3.0", licenseUrl: BY_SA_3 },
  rubinstein: { file: "Akiba-RubinsteinC.jpg", author: null, license: "PD", licenseUrl: null },
  ding: { file: "Ding_Liren_at_the_46th_FIDE_Chess_Olympiad.jpg", author: "TheBoburshokh", license: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/" },
};

/** Where the picture's page on Commons is (author, licence, original). */
export const commonsPage = (file: string) => `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file)}`;
