import mongoose from 'mongoose';
import auditPlugin from './auditPlugin.js';

// Adds the Audit Trail recorder to every model compiled from here on, so it
// must be imported before any model - it is the first import of app.js.
// Only top-level schemas get it (embedded ones are saved with their parent).
mongoose.set('applyPluginsToChildSchemas', false);
mongoose.plugin(auditPlugin);
