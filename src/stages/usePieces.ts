// The crochet pieces of the current model: suggested automatically, then
// changed by the user (click to add, bigger / smaller, join back on).

import { useCallback, useEffect, useMemo, useState } from 'react'
import { cutAt, partsFromCuts, preparePartModel, resizeCut, suggestCuts, type Cut, type PartModel } from '../lib/parts'
import { simplifyMesh } from '../lib/simplify'
import type { MeshData } from '../lib/slice'

export function usePieces(mesh: MeshData | null) {
  const [partModel, setPartModel] = useState<PartModel | null>(null)
  const [suggested, setSuggested] = useState<Cut[]>([])
  const [cuts, setCuts] = useState<Cut[]>([])
  /** The selected piece, as an index into `cuts`. */
  const [selected, setSelected] = useState<number | null>(null)
  const [finding, setFinding] = useState(false)
  const [message, setMessage] = useState('')

  // A new model: lighten it and look for pieces. This takes a second or two,
  // so let the page show "Finding pieces..." first.
  useEffect(() => {
    setPartModel(null)
    setCuts([])
    setSelected(null)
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
      if (!partModel || selected === null) return
      const cut = cuts[selected]
      const next = resizeCut(partModel, cut, direction)
      setMessage(next === cut ? (direction > 0 ? 'This is as big as this piece goes.' : 'This is as small as this piece goes.') : '')
      setCuts((c) => c.map((x, i) => (i === selected ? next : x)))
    },
    [partModel, cuts, selected],
  )

  const remove = useCallback(() => {
    if (selected === null) return
    setCuts((c) => c.filter((_, i) => i !== selected))
    setSelected(null)
    setMessage('')
  }, [selected])

  const reset = useCallback(() => {
    setCuts(suggested)
    setSelected(null)
    setMessage('')
  }, [suggested])

  const select = useCallback((cutIndex: number | null) => {
    setSelected(cutIndex)
    setMessage('')
  }, [])

  return { finding, partModel, cuts, grouping, selected, message, addAt, select, resize, remove, reset, isSuggested: cuts === suggested }
}

export type Pieces = ReturnType<typeof usePieces>
