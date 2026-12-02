import type { Metadata } from 'next';
import { AZKARA_CHAPTERS, firstName, nameLetters, sectionRef } from '@/lib/letters';
import { hebNum } from '@/lib/hebrew';
import { site } from '@/lib/site';
import { getSegmentVerses, TEXT_CREDIT } from '@/lib/text';
import { LettersReader, type LetterSection } from './LettersReader';

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ full?: string }> }): Promise<Metadata> {
  const { full } = await searchParams;
  return full === '1'
    ? { title: 'סדר אזכרה', description: 'שבעת הפרקים הנהוגים באזכרה, ופרק קי״ט לפי אותיות השם ואותיות נשמה.' }
    : { title: 'פרק קי״ט לפי אותיות השם', description: 'פסוקי פרק קי״ט לפי אותיות השם ואותיות נשמה, כמנהג ביארצייט ובקבר.' };
}

const NESHAMA = ['נ', 'ש', 'מ', 'ה'];

export default async function LettersPage({ searchParams }: { searchParams: Promise<{ name?: string; for?: string; n?: string; full?: string }> }) {
  const { name: raw, for: back, n, full } = await searchParams;
  const name = (raw ?? firstName(site.honoree)).trim().slice(0, 40);
  const build = (letters: string[]): LetterSection[] =>
    letters.map((letter) => ({ letter, verses: getSegmentVerses(sectionRef(letter), 0) }));
  const chapters = full === '1'
    ? AZKARA_CHAPTERS.map((ch) => ({ chapter: ch, label: hebNum(ch), verses: getSegmentVerses(`Psalms.${ch}`, 0) }))
    : [];
  return (
    <LettersReader
      name={name}
      nameSections={build(nameLetters(name))}
      neshamaSections={build(NESHAMA)}
      chapters={chapters}
      back={back && /^[a-z0-9]{4,12}$/.test(back) ? `/c/${back}` : '/tehillim'}
      credit={TEXT_CREDIT}
      withNeshama={n !== '0'}
    />
  );
}
