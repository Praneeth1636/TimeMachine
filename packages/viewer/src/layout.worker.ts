import { makeLayout } from './layout'
self.onmessage = (e: MessageEvent<[string, number][]>) =>
  self.postMessage(makeLayout(e.data))
