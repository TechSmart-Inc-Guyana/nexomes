import process from 'node:process'
import { handleCleaningSlots } from '../lib/cleaning.js'

export const handler = async function () {
  const { statusCode, body } = await handleCleaningSlots(process.env)
  return { statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) }
}
