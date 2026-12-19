import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkPassword, makeToken, readToken } from '../auth.js'
import { initialState, publicState, mergeIncoming } from '../state.js'

test('el estado inicial guarda contraseñas solo como hash', () => {
  const s = initialState()
  const admin = s.users.find((u) => u.username === 'admin')
  assert.equal(admin.password, undefined)
  assert.ok(checkPassword('admin123', admin.passwordHash))
  assert.ok(!JSON.stringify(publicState(s)).includes('scrypt'))
})

test('una contraseña nueva se convierte en hash y sin contraseña se conserva la anterior', () => {
  const stored = initialState()
  const incoming = publicState(stored)
  incoming.users = incoming.users.map((u) => u.username === 'jefe' ? { ...u, password: 'otra123' } : u)
  const next = mergeIncoming(incoming, stored)
  assert.ok(checkPassword('otra123', next.users.find((u) => u.username === 'jefe').passwordHash))
  assert.ok(checkPassword('admin123', next.users.find((u) => u.username === 'admin').passwordHash))
})

test('los tokens alterados no son válidos', () => {
  const t = makeToken('u1')
  assert.equal(readToken(t), 'u1')
  assert.equal(readToken(t.slice(0, -2) + 'xx'), null)
})
