import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

export interface FootballCache {
  read(key: string): Promise<unknown>
  write(key: string, value: unknown): Promise<void>
}

export function fileFootballCache(dir = '.cache/football'): FootballCache {
  return {
    async read(key) {
      return JSON.parse(await readFile(resolve(dir, key), 'utf8')) as unknown
    },
    async write(key, value) {
      const file = resolve(dir, key)
      const temporary = `${file}.${randomUUID()}.tmp`
      await mkdir(dir, { recursive: true })
      try {
        await writeFile(temporary, JSON.stringify(value), 'utf8')
        await rename(temporary, file)
      } finally {
        await rm(temporary, { force: true })
      }
    },
  }
}
