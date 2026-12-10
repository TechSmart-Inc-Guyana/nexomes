import process from 'node:process'
import { handleCleaningSubmit } from '../lib/cleaning.js'

export const handler = async function (event) {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ success: false, message: 'Method not allowed.' }) }
  }
  if ((event.body || '').length > 20000) {
    return { statusCode: 413, headers, body: JSON.stringify({ success: false, message: 'Request too large.' }) }
  }
  const { statusCode, body } = await handleCleaningSubmit(process.env, event.body)
  return { statusCode, headers, body: JSON.stringify(body) }
}
