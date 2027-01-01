/**
 * Radio recordings that came with the rider's own courses. They are too large
 * for the storage that holds the courses, so they have a database of their own.
 */
import type { CourseRadio } from "@wattlap/course-files";

export type CourseClips = NonNullable<CourseRadio["clips"]>;

const STORE = "clips";

function run<T>(mode: IDBTransactionMode, ask: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open("wattlap-radio", 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const transaction = db.transaction(STORE, mode);
      const request = ask(transaction.objectStore(STORE));
      transaction.oncomplete = () => {
        db.close();
        resolve(request.result);
      };
      transaction.onabort = transaction.onerror = () => {
        db.close();
        reject(transaction.error);
      };
    };
  });
}

export const saveClips = (courseId: string, clips: CourseClips): Promise<unknown> => run("readwrite", (s) => s.put(clips, courseId));
export const deleteClips = (courseId: string): Promise<unknown> => run("readwrite", (s) => s.delete(courseId));

/** The recordings of all saved courses together. None when the browser blocks storage. */
export async function loadClips(): Promise<Required<CourseClips>> {
  const all: CourseClips[] = await run("readonly", (s) => s.getAll()).catch(() => []);
  return {
    director: Object.assign({}, ...all.map((c) => c.director)),
    commentator: Object.assign({}, ...all.map((c) => c.commentator)),
  };
}
