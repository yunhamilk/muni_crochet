// The crochet pieces of the current model: suggested automatically, then
// changed by the user (click to add, bigger / smaller, join back on), and
// each one reshaped on its own (size, length, width, turn, move).

import { useCallback, useEffect, useMemo, useState } from 'react'
import { cutAt, partsFromCuts, preparePartModel, resizeCut, suggestCuts, type Cut, type PartModel } from '../lib/parts'
import { NO_EDIT, type PieceEdit } from '../lib/pose'
import { simplifyMesh } from '../lib/simplify'
import type { MeshData } from '../lib/slice'

export function usePieces(mesh: MeshData | null) {
  const [partModel, setPartModel] = useState<PartModel | null>(null)
  const [suggested, setSuggested] = useState<Cut[]>([])
  const [cuts, setCuts] = useState<Cut[]>([])
  /** The selected piece, as an index into `cuts` (-1 = the body). */
  const [selected, setSelected] = useState<number | null>(null)
  /** Each piece's changes, kept with its cut (or 'body') so they survive adding and removing other pieces. */
  const [editMap, setEditMap] = useState<Map<Cut | 'body', PieceEdit>>(new Map())
  const [finding, setFinding] = useState(false)
  const [message, setMessage] = useState('')

  // A new model: lighten it and look for pieces. This takes a second or two,
  // so let the page show "Finding pieces..." first.
  useEffect(() => {
    setPartModel(null)
    setCuts([])
    setSelected(null)
    setEditMap(new Map())
    setMessage('')
    if (!mesh) return
    let live = true
    setFinding(true)
    const timer = setTimeout(async () => {
      const pm = preparePartModel(await simplifyMesh(mesh))
      if (!live) return
      const s = suggestCuts(pm)
      if (!live) return
      setPartModel(pm)
      setSuggested(s)
      setCuts(s)
      setFinding(false)
    }, 50)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [mesh])

  const grouping = useMemo(() => (partModel ? partsFromCuts(partModel, cuts) : null), [partModel, cuts])
  /** The changes to every part (index = part id). */
  const edits = useMemo(
    () => grouping?.parts.map((p) => editMap.get(p.cut < 0 ? 'body' : cuts[p.cut]) ?? NO_EDIT) ?? [],
    [grouping, editMap, cuts],
  )
  const keyOf = useCallback((sel: number) => (sel < 0 ? 'body' : cuts[sel]), [cuts])
  /** The selected piece's changes. */
  const edit = selected === null ? NO_EDIT : editMap.get(keyOf(selected)) ?? NO_EDIT
  const setEdit = useCallback(
    (e: PieceEdit) => {
      if (selected === null) return
      setEditMap((m) => new Map(m).set(keyOf(selected), e))
    },
    [selected, keyOf],
  )

  /** Make a new piece around a clicked point. */
  const addAt = useCallback(
    (vertex: number) => {
      if (!partModel) return
      const cut = cutAt(partModel, vertex)
      if (!cut) {
        setMessage('No crease found around there to cut along. Try clicking nearer the end of the part.')
        return
      }
      setMessage('')
      setCuts((c) => [...c, cut])
      setSelected(cuts.length)
    },
    [partModel, cuts.length],
  )

  const resize = useCallback(
    (direction: 1 | -1) => {
      if (!partModel || selected === null || selected < 0) return
      const cut = cuts[selected]
      const next = resizeCut(partModel, cut, direction)
      setMessage(next === cut ? (direction > 0 ? 'This is as big as this piece goes.' : 'This is as small as this piece goes.') : '')
      setCuts((c) => c.map((x, i) => (i === selected ? next : x)))
      // Keep its shape changes.
      setEditMap((m) => {
        const e = m.get(cut)
        return e ? new Map(m).set(next, e) : m
      })
    },
    [partModel, cuts, selected],
  )

  const remove = useCallback(() => {
    if (selected === null || selected < 0) return
    setCuts((c) => c.filter((_, i) => i !== selected))
    setSelected(null)
    setMessage('')
  }, [selected])

  const reset = useCallback(() => {
    setCuts(suggested)
    setSelected(null)
    setEditMap(new Map())
    setMessage('')
  }, [suggested])

  const select = useCallback((cutIndex: number | null) => {
    setSelected(cutIndex)
    setMessage('')
  }, [])

  return {
    finding, partModel, cuts, grouping, selected, message, addAt, select, resize, remove, reset,
    edits, edit, setEdit,
    isSuggested: cuts === suggested && editMap.size === 0,
  }
}

export type Pieces = ReturnType<typeof usePieces>
