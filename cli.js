#!/usr/bin/env node
import {existsSync} from 'node:fs'
if(existsSync(new URL('./scripts/build.mjs',import.meta.url))) await import('./scripts/build.mjs')
await import('./dist/client.js')
