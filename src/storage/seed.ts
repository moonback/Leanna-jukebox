import type { JukeboxDatabase } from './database';
import type { Category } from '../types/category';
import type { Song } from '../types/song';
import { DEFAULT_MUSIC } from '../data/defaultMusic';
import { CURRENT_SCHEMA_VERSION, type ParentSettings } from '../types/settings';

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'cat-comptines', title: 'Music', illustration: 'note', sortOrder: 0 },
  { id: 'cat-disney', title: 'Disney', illustration: 'star', sortOrder: 1 },
  { id: 'cat-dessins-animes', title: 'Dessins animés', illustration: 'rainbow', sortOrder: 2 },
  { id: 'cat-animaux', title: 'Animaux', illustration: 'panda', sortOrder: 3 },
  { id: 'cat-preferees', title: 'Chansons préférées', illustration: 'bear', sortOrder: 4 },
  { id: 'cat-danse', title: 'Danse', illustration: 'sun', sortOrder: 5 },
  { id: 'cat-histoires', title: 'Histoires musicales', illustration: 'cloud', sortOrder: 6 },
];

const DEFAULT_MUSIC_SEED_KEY = 'default-music-v1';

export function defaultSettings(): ParentSettings {
  return {
    key: 'parent',
    failedAttempts: 0,
    lockedUntil: 0,
    maxSessionMinutes: 0,
    maxVolumePreference: 80,
    childMode: false,
    soundsEnabled: false,
    fullscreenMode: false,
    videosEnabled: false,
    schemaVersion: CURRENT_SCHEMA_VERSION,
  };
}

/**
 * Initialise les catégories et ajoute la bibliothèque musicale une seule fois.
 * Les chansons déjà présentes et les modifications de l'utilisateur sont conservées.
 */
export async function ensureSeeded(database: JukeboxDatabase, now = Date.now()): Promise<void> {
  await database.transaction('rw', database.categories, database.songs, database.settings, database.syncMeta, async () => {
    if ((await database.categories.count()) === 0) {
      await database.categories.bulkAdd(DEFAULT_CATEGORIES);
      // Une réinitialisation complète doit aussi réamorcer la bibliothèque musicale.
      await database.syncMeta.delete(DEFAULT_MUSIC_SEED_KEY);
    } else {
      const musicCategory = await database.categories.get('cat-comptines');
      if (musicCategory?.title === 'Comptines') {
        await database.categories.update('cat-comptines', { title: 'Music' });
      }
    }

    if (!(await database.syncMeta.get(DEFAULT_MUSIC_SEED_KEY))) {
      const existingSongs = await database.songs.toArray();
      const existingById = new Map(existingSongs.map((song) => [song.id, song]));
      const songsToAdd: Song[] = DEFAULT_MUSIC
        .filter((song) => !existingById.has(song.id))
        .map((song) => ({ ...song, createdAt: now, updatedAt: now }));
      if (songsToAdd.length > 0) await database.songs.bulkAdd(songsToAdd);

      // Met à niveau les deux anciennes chansons de démonstration uniquement si elles n'ont pas été modifiées.
      const legacySamples = [
        { id: 'sample-1', title: 'Waka Waka (This Time for Africa)', youtubeVideoId: 'pRpeEdMmmQ0', illustration: 'sun', sortOrder: 0 },
        { id: 'sample-2', title: 'Dai Dai', youtubeVideoId: 'fcnDmrtj6Sk', illustration: 'star', sortOrder: 1 },
      ] as const;
      for (const legacy of legacySamples) {
        const current = existingById.get(legacy.id);
        const imported = DEFAULT_MUSIC.find((song) => song.id === legacy.id);
        if (
          current && imported &&
          current.title === legacy.title &&
          current.youtubeVideoId === legacy.youtubeVideoId &&
          current.categoryId === 'cat-danse' &&
          current.illustration === legacy.illustration &&
          current.favorite === false &&
          current.sortOrder === legacy.sortOrder
        ) {
          await database.songs.update(legacy.id, {
            title: imported.title,
            youtubeVideoId: imported.youtubeVideoId,
            categoryId: imported.categoryId,
            illustration: imported.illustration,
            favorite: imported.favorite,
            sortOrder: imported.sortOrder,
            updatedAt: now,
          });
        }
      }
      await database.syncMeta.put({ key: DEFAULT_MUSIC_SEED_KEY, value: 'done' });
    }

    if ((await database.settings.get('parent')) === undefined) {
      await database.settings.put(defaultSettings());
    }
  });
}
