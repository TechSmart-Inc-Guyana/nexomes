import process from 'node:process'
import { handleSlots } from '../lib/booking.js'

export const handler = async function () {
  const { statusCode, body } = await handleSlots(process.env)
  return { statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) }
}
