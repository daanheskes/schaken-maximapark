import { test } from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

test('editing uses the event form and preserves existing values and the started tournament tag', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' })
  try {
    const { CreateEventModal } = await server.ssrLoadModule('/src/components/timeline/createEventModal.tsx')
    const event = {
      id: 'existing',
      title: 'Bestaand toernooi',
      startsAt: new Date(2020, 5, 3, 22, 17),
      durationMinutes: 75,
      tag: 'Toernooi',
      tournamentStatus: 'started',
      visibility: 'private',
      createdBy: 'owner',
      publishedByAdmin: false,
      participants: [],
    }
    const html = renderToStaticMarkup(React.createElement(CreateEventModal, {
      isOpen: true,
      isAdmin: false,
      isSubmitting: false,
      event,
      onClose: () => {},
      onSubmit: async () => true,
    }))
    assert.match(html, /Speelmoment wijzigen/)
    assert.match(html, /wo 3 juni 2020/i)
    assert.match(html, /Huidige starttijd 22:17 blijft behouden/)
    assert.match(html, /aria-label="Startuur"[^>]*><option value="" selected=""/)
    assert.match(html, /aria-label="Startminuten"[^>]*disabled=""[^>]*><option value="" selected=""/)
    assert.match(html, /value="1\.25"/)
    assert.match(html, /<select disabled=""[^>]*>[\s\S]*?<option value="Toernooi" selected=""/)
    assert.match(html, /<option value="private" selected="">/)
    assert.match(html, /tag kan na de start van een toernooi niet meer worden gewijzigd/i)
    const openHtml = renderToStaticMarkup(React.createElement(CreateEventModal, {
      isOpen: true,
      isAdmin: false,
      isSubmitting: false,
      event: { ...event, title: 'Kort', tournamentStatus: 'open' },
      onClose: () => {},
      onSubmit: async () => true,
    }))
    const tagSelect = openHtml.match(/>Tag<\/span><select([^>]*)>/)
    assert.ok(tagSelect)
    assert.doesNotMatch(tagSelect[1], /disabled/)
    const submitButton = openHtml.match(/<button type="submit"([^>]*)>/)
    assert.ok(submitButton)
    assert.doesNotMatch(submitButton[1], /disabled=""/)
  } finally {
    await server.close()
  }
})

test('editing filters elapsed hours and minutes without silently rescheduling an existing event', async (t) => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' })
  try {
    const { CreateEventModal } = await server.ssrLoadModule('/src/components/timeline/createEventModal.tsx')
    t.mock.timers.enable({ apis: ['Date'], now: new Date(2027, 0, 1, 17, 20) })
    const event = {
      id: 'existing', title: 'Bestaand toernooi', startsAt: new Date(2027, 0, 1, 17, 45),
      durationMinutes: 120, tag: 'Toernooi', tournamentStatus: 'open', visibility: 'private',
      createdBy: 'owner', publishedByAdmin: false, participants: [],
    }
    const render = (startsAt: Date) => renderToStaticMarkup(React.createElement(CreateEventModal, {
      isOpen: true, isAdmin: false, isSubmitting: false, event: { ...event, startsAt },
      onClose: () => {}, onSubmit: async () => true,
    }))
    const select = (html: string, label: string) => {
      const match = html.match(new RegExp(`<select aria-label="${label}"[^>]*>([\\s\\S]*?)</select>`))
      assert.ok(match)
      return match[1]
    }
    const future = render(event.startsAt)
    const hours = select(future, 'Startuur')
    const minutes = select(future, 'Startminuten')
    assert.doesNotMatch(hours, /value="16"/)
    assert.match(hours, /value="17" selected=""/)
    assert.doesNotMatch(minutes, /value="(?:00|15)"/)
    assert.match(minutes, /value="30"/)
    assert.match(minutes, /value="45" selected=""/)
    const creation = renderToStaticMarkup(React.createElement(CreateEventModal, {
      isOpen: true, isAdmin: false, isSubmitting: false, onClose: () => {}, onSubmit: async () => true,
    }))
    const optionValues = (content: string) => [...content.matchAll(/<option value="([^"]*)"/g)].map((match) => match[1])
    assert.deepEqual(optionValues(hours), optionValues(select(creation, 'Startuur')))
    assert.deepEqual(optionValues(minutes), optionValues(select(creation, 'Startminuten')))

    const elapsed = render(new Date(2027, 0, 1, 16, 15))
    assert.match(elapsed, /Huidige starttijd 16:15 blijft behouden/)
    assert.doesNotMatch(select(elapsed, 'Startuur'), /value="16"/)
    assert.match(select(elapsed, 'Startuur'), /value="" selected=""/)
    assert.doesNotMatch(elapsed.match(/<button type="submit"([^>]*)>/)![1], /disabled=""/)

    const tomorrow = render(new Date(2027, 0, 2, 8, 15))
    assert.match(select(tomorrow, 'Startuur'), /value="08" selected=""/)
    assert.match(select(tomorrow, 'Startminuten'), /value="15" selected=""/)

    t.mock.timers.setTime(new Date(2027, 0, 1, 20, 59).getTime())
    const afterHours = render(new Date(2027, 0, 1, 20, 0))
    assert.match(afterHours, /Huidige starttijd 20:00 blijft behouden/)
    assert.doesNotMatch(select(afterHours, 'Startuur'), /value="20"/)
    assert.doesNotMatch(afterHours.match(/<button type="submit"([^>]*)>/)![1], /disabled=""/)
  } finally {
    t.mock.timers.reset()
    await server.close()
  }
})
