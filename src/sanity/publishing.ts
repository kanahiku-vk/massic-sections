import { useState } from 'react';
import { definePlugin, type DocumentActionComponent, useClient } from 'sanity';
import {
  normalizePublishingPath,
  publishingRouteId,
  publishingRouteType,
  type PublicationSource,
  type PublishingRoute,
} from '../core/publishing.ts';

function guardedPublish(Publish: DocumentActionComponent): DocumentActionComponent {
  const MassicPublish: DocumentActionComponent = function MassicPublish(props) {
    const original = Publish(props);
    const client = useClient({ apiVersion: '2025-02-19' }).withConfig({ useCdn: false, perspective: 'raw' });
    const [pending, setPending] = useState(false);
    const [issue, setIssue] = useState('');
    const draft = props.draft;
    const source = (draft?.massicSource || props.published?.massicSource) as PublicationSource | undefined;
    if (!original || !source?.publicationId) return original;
    return {
      ...original,
      disabled: original.disabled || pending || draft?._id !== `drafts.${props.id}`,
      label: pending ? 'Publishing…' : 'Publish',
      dialog: issue
        ? { type: 'dialog', header: 'Could not publish', content: issue, onClose: () => setIssue('') }
        : original.dialog,
      onHandle: async () => {
        if (draft?._id !== `drafts.${props.id}` || pending || !source.publicationPath) return;
        setPending(true);
        try {
          const path =
            props.type === 'blogPost' ? `/blog/${(draft.slug as { current?: string })?.current}/` : draft.path;
          if (typeof path !== 'string' || path !== source.publicationPath || path !== normalizePublishingPath(path)) {
            throw new Error('Change the published URL from Massic.');
          }
          const [route, current] = await Promise.all([
            client.getDocument<PublishingRoute>(await publishingRouteId(path)),
            client.getDocument(props.id),
          ]);
          if (
            route?._type !== publishingRouteType ||
            route.path !== path ||
            route.documentId !== props.id ||
            route.documentType !== props.type ||
            !['page', 'replacement'].includes(route.kind)
          ) {
            throw new Error('Massic no longer owns this URL. Reopen the publishing review in Massic.');
          }
          const base = route.baseRevision === 'none' ? undefined : route.baseRevision || props.published?._rev;
          if (current?._rev !== base)
            throw new Error('The published page changed after this draft was created. Review the changes in Studio.');
          const bare = path.slice(0, -1);
          const collision = await client.fetch<boolean>(
            `defined(*[
            (_type == "sitePage" && path in $paths) ||
            (_type == "blogPost" && slug.current == $blogSlug && defined(slug.current)) ||
            (_type == "redirect" && from in $paths) ||
            (_type == "massicPage" && routePath in $legacy) ||
            (_id in path("versions.**") && sanity::versionOf($documentId))
          ][!(_id in $ids)][0]._id)`,
            {
              paths: [path, bare],
              blogSlug: props.type === 'blogPost' ? bare.split('/')[2] : null,
              legacy: [path, bare, bare.slice(1)],
              ids: [props.id, draft._id],
              documentId: props.id,
            }
          );
          if (collision) throw new Error('Another document uses this URL. Resolve the conflict in Studio or Massic.');
          const fields = Object.fromEntries(Object.entries(draft).filter(([key]) => !key.startsWith('_')));
          const unset = Object.keys(current || {}).filter((key) => !key.startsWith('_') && !Object.hasOwn(fields, key));
          const mutations = [
            current
              ? { patch: { id: props.id, ifRevisionID: current._rev, set: fields, unset } }
              : { create: { _id: props.id, _type: props.type, ...fields } },
            { delete: { id: draft._id, ifRevisionID: draft._rev } },
            { patch: { id: route._id, ifRevisionID: route._rev, set: { baseRevision: '' } } },
          ];
          await client.request({
            method: 'POST',
            uri: `/data/mutate/${client.config().dataset}`,
            query: { visibility: 'sync' },
            body: { mutations },
          });
          props.onComplete();
        } catch (error) {
          const conflict = typeof error === 'object' && error && 'statusCode' in error && error.statusCode === 409;
          setIssue(
            conflict
              ? 'The page changed in Studio. Refresh this document and review the changes.'
              : error instanceof Error
                ? error.message
                : 'The draft could not be published.'
          );
        } finally {
          setPending(false);
        }
      },
    };
  };
  MassicPublish.action = 'publish';
  return MassicPublish;
}

const wrapped = new WeakMap<DocumentActionComponent, DocumentActionComponent>();

/** Install alongside withMassicSchema(types, { publishing: true }). */
export const massicPublishingPlugin = definePlugin({
  name: 'massic-web-v2-publishing',
  document: {
    newDocumentOptions: (options) => options.filter(({ templateId }) => templateId !== publishingRouteType),
    actions: (actions, { schemaType }) => {
      if (schemaType !== 'sitePage' && schemaType !== 'blogPost') return actions;
      return actions.map((action) => {
        if (action.action !== 'publish') return action;
        const existing = wrapped.get(action);
        if (existing) return existing;
        const next = guardedPublish(action);
        wrapped.set(action, next);
        return next;
      });
    },
  },
});
