import { hydrate } from 'svelte';
import Consumer from './Consumer.svelte';

hydrate(Consumer, { target: document.querySelector('main') });
