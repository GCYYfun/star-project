import { hydrate } from 'svelte';
import InteractiveConsumer from './InteractiveConsumer.svelte';

hydrate(InteractiveConsumer, { target: document.querySelector('main') });
