<script lang="ts">
  import Compass from '@lucide/svelte/icons/compass';
  import Hammer from '@lucide/svelte/icons/hammer';
  import MapPin from '@lucide/svelte/icons/map-pin';
  import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
  import Check from '@lucide/svelte/icons/check';
  import type { Contact, Session } from '@star/contacts';
  import Invitations from '@star/contacts/Invitations.svelte';

  let { session, person }: { session: Session; person: Contact } = $props();
  const last = $derived(
    session.decisions[person.id]?.find((t) => t.status === 'completed' && t.result !== 'ok')
  );
  let asking = $state('');
  const plan = $derived(session.forecasts[person.id]?.find((item) => item.time === last?.time));
  $effect(() => {
    void session.refreshPlans(person.id);
  });
  const trip = $derived(session.journey?.guide === person.id ? session.journey : null);
  async function explore() {
    asking = 'journey';
    try {
      if (trip) await session.withdraw(trip);
      else await session.explore(person.id);
    } finally {
      asking = '';
    }
  }
  async function invite(site: string) {
    asking = site;
    try {
      await session.cooperate(person.id, site);
    } finally {
      asking = '';
    }
  }
</script>

<div class="status">
  <p><MapPin size={15} />{person.activity}</p>
  {#if last?.result && !last.result.startsWith('已出发') && last.result !== '已停下。'}
    <p>{last.result}</p>
  {/if}
  {#if plan?.following.length}
    <p class="forecast">预计下一步 · {plan.following[0]}</p>
  {/if}
  {#if person.linked}
    <div class="preference">
      <Invitations {session} resident={person.id} />
      <span>每天至多一次，开工前由你确认。</span>
    </div>
    {#if !session.journey || trip}
      <div class="job">
        <Compass size={16} />
        {#if trip}
          <span>{trip.destination ? '相约去' + trip.destination : '等' + person.name + '选地点…'}</span>
        {:else}
          <span>让{person.name}选地点，离岛后也能收到见闻。</span>
        {/if}
        <button disabled={!!asking || !session.connected} onclick={explore}>
          {trip ? '取消探险' : '结伴探险'}
        </button>
      </div>
      {#if trip?.site}
        <a href="/game/" data-sveltekit-reload>回到岛上会合<ArrowUpRight size={14} /></a>
      {/if}
    {/if}
    {#each session.works.filter((w) => !w.completed) as work}
      {@const promised = session.commitments.some(
        (p) => p.site === work.site && p.contact === person.id
      )}
      <div class="job">
        <strong>{work.name}</strong>
        <span>还缺{work.remaining}</span>
        {#if promised}
          <span class="pledged"><Check size={15} />已约好共建</span>
        {:else}
          <button disabled={!!asking || !session.connected} onclick={() => invite(work.site)}>
            <Hammer size={15} />{asking === work.site ? '邀请中…' : '邀请共建'}
          </button>
        {/if}
      </div>
    {/each}
    {#if !trip && !session.works.some((w) => !w.completed)}
      <a href="/game/" data-sveltekit-reload>到岛上发起共建<ArrowUpRight size={14} /></a>
    {/if}
  {/if}
</div>

<style>
  .preference {
    display: flex;
    gap: 2px 10px;
    flex-wrap: wrap;
    align-items: center;
    margin-top: 6px;
  }
  .preference span {
    color: #466659;
    font-size: 0.78rem;
  }
  .status {
    font-size: 0.84rem;
  }
  p,
  .job,
  .pledged,
  a,
  button {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
  }
  p {
    margin-top: 6px;
    color: #395c54;
  }
  p:first-child {
    color: #24574d;
  }
  .forecast {
    color: #466659;
  }
  .job {
    gap: 8px;
    margin-top: 9px;
  }
  .pledged {
    color: #20584c;
  }
  a {
    font-weight: 500;
    color: var(--focus);
    padding: 6px 0;
    text-underline-offset: 3px;
  }
  .job button {
    font-weight: 500;
    padding: 6px 9px;
    border-radius: 7px;
    background: #fff;
  }
</style>
