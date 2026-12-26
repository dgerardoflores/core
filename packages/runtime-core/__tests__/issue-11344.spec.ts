import {
  type ComponentOptions,
  Suspense,
  defineComponent,
  h,
  nextTick,
  nodeOps,
  onMounted,
  onUnmounted,
  ref,
  render,
  shallowRef,
} from '@vue/runtime-test'

async function trace(withSuspense: boolean) {
  const events: string[] = []
  const component = (name: string) =>
    defineComponent({
      setup(_, { expose }) {
        expose({ name })
        onMounted(() => events.push('mounted:' + name))
        onUnmounted(() => events.push('unmounted:' + name))
        return () => h('div', name)
      },
    })
  const Home = component('home')
  const About = component('about')
  const current = shallowRef(Home)
  const App = {
    render() {
      const child = () =>
        h(current.value, {
          ref: (value: any) => events.push('ref:' + (value?.name || 'null')),
        })
      return withSuspense ? h(Suspense, null, { default: child }) : child()
    },
  }
  render(h(App), nodeOps.createElement('div'))
  await nextTick()
  events.length = 0
  current.value = About
  await nextTick()
  return events
}

test('clears the outgoing root ref before publishing the replacement', async () => {
  const direct = await trace(false)
  const suspense = await trace(true)
  expect(suspense.filter(event => event.startsWith('ref:'))).toEqual(
    direct.filter(event => event.startsWith('ref:')),
  )
})

test('retained inner suspense exposes its ref before onResolve', async () => {
  const show = ref(false)
  const calls: string[] = []
  let assigned = false
  const Active = {
    render: () =>
      show.value
        ? h(
            Suspense,
            {
              onResolve: () =>
                calls.push(assigned ? 'resolve:assigned' : 'resolve:empty'),
            },
            {
              default: () =>
                h('input', {
                  ref: (el: unknown) => {
                    assigned = !!el
                    calls.push(el ? 'ref' : 'clear')
                  },
                }),
            },
          )
        : h('span'),
  }
  const Slow = {
    async setup() {
      await new Promise<void>(() => {})
      return () => h('i')
    },
  }
  const current = shallowRef<ComponentOptions>(Active)
  render(
    h({ render: () => h(Suspense, null, { default: () => h(current.value) }) }),
    nodeOps.createElement('div'),
  )
  current.value = Slow
  await nextTick()
  show.value = true
  await nextTick()
  expect(calls).toEqual(['ref', 'resolve:assigned'])
})

test('publishes a shared root ref after clearing the previous root', async () => {
  const component = (name: string) =>
    defineComponent({
      setup(_, { expose }) {
        expose({ name })
        return () => h('div', name)
      },
    })
  const current = shallowRef(component('home'))
  const calls: (string | null)[] = []
  const setRef = (value: unknown) => {
    calls.push(value ? (value as { name: string }).name : null)
  }
  render(
    h({
      render: () =>
        h(Suspense, null, { default: () => h(current.value, { ref: setRef }) }),
    }),
    nodeOps.createElement('div'),
  )
  await nextTick()
  calls.length = 0
  current.value = component('about')
  await nextTick()
  expect(calls).toEqual([null, 'about'])
})

test('publishes a replacement root ref before onResolve', async () => {
  const current = shallowRef({ render: () => h('p') })
  const values: string[] = []
  let value = ''
  const setRef = (v: unknown) => {
    value = v ? 'set' : 'clear'
  }
  const Other = { render: () => h('b') }
  render(
    h({
      render: () =>
        h(
          Suspense,
          { onResolve: () => values.push(value) },
          { default: () => h(current.value, { ref: setRef }) },
        ),
    }),
    nodeOps.createElement('div'),
  )
  current.value = Other
  await nextTick()
  expect(values[values.length - 1]).toBe('set')
})
