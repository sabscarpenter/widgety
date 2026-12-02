// Entry of the bundle: connects the plugin to the core (handshake) and mounts it.
import { startPlugin } from '@widgety/plugin-sdk';
import plugin from './plugin';

startPlugin(plugin);
