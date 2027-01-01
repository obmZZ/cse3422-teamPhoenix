import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import {
  ArrowLeft,
  Check,
  ImagePlus,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  createPostSchema,
  updatePostSchema,
  validateImageFile,
  MAX_IMAGE_BYTES,
  MAX_IMAGES_PER_POST,
  POST_TYPES,
  POST_TYPE_META,
  type PostDetail,
  type PostType,
} from '@qonnect/shared';
import { api, ApiError, uploadImage, type UploadedMedia } from '../api/client';
import { useAcademicStructure, usePageTitle } from '../lib/hooks';
import { useToast } from '../components/ToastProvider';
import { ErrorState, Field, PageHeader, SectionLabel, Skeleton, ui } from '../components/ui';
import { PostTypeTag, POST_TYPE_ICON } from '../components/PostTypeTag';
import { useApiResource } from '../lib/useApiResource';
import styles from './ComposerPage.module.css';

const MAX_IMAGE_MB = Math.round(MAX_IMAGE_BYTES / (1024 * 1024));

type ComposerImage = Pick<
  UploadedMedia,
  'id' | 'url' | 'thumbUrl' | 'width' | 'height' | 'altText'
>;

interface PendingFile {
  key: string;
  file: File;
  altText: string;
  progress: number;
  error: string | null;
  uploading: boolean;
}

function parseTags(value: string): string[] {
  return [
    ...new Set(
      value
        .split(/[\s,]+/)
        .map((tag) => tag.replace(/^#+/, '').trim())
        .filter(Boolean),
    ),
  ];
}

/**
 * The composer is deliberately one page, not a wizard. Questions, knowledge,
 * discussions, and academic images share most fields; the type only changes the
 * guidance and whether an image is mandatory. Images upload before publishing so
 * a post is never created with missing media.
 */
export function ComposerPage() {
  const { id } = useParams<{ id: string }>();
  const editing = Boolean(id);
  usePageTitle(editing ? 'Edit post' : 'Write a post');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const structure = useAcademicStructure();
  const { notify } = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const existing = useApiResource<{ post: PostDetail }>(editing ? `/posts/${id}` : null);

  const [type, setType] = useState<PostType>('question');
  const [values, setValues] = useState({
    title: '',
    body: '',
    subjectId: '',
    academicSessionId: '',
    tagsInput: '',
  });
  const [images, setImages] = useState<ComposerImage[]>([]);
  const [pending, setPending] = useState<PendingFile[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [prefilled, setPrefilled] = useState(false);

  const subjectOptions = useMemo(
    () => [...(structure.data?.subjects ?? [])].sort((a, b) => a.code.localeCompare(b.code)),
    [structure.data?.subjects],
  );
  const activeSubject = subjectOptions.find((subject) => subject.id === values.subjectId);

  // Prefill an existing post once. Later navigations within the edit route are
  // handled by a remount in App's route keying, so this never fights typing.
  useEffect(() => {
    const post = existing.data?.post;
    if (!editing || !post || prefilled) return;
    setType(post.type);
    setValues({
      title: post.title,
      body: post.body,
      subjectId: post.subject.id,
      academicSessionId: post.academicSession?.id ?? '',
      tagsInput: post.tags.map((tag) => `#${tag}`).join(' '),
    });
    setImages(
      post.images.map((image) => ({
        id: image.id,
        url: image.url,
        thumbUrl: image.thumbUrl,
        width: image.width,
        height: image.height,
        altText: image.altText,
      })),
    );
    setPrefilled(true);
  }, [editing, existing.data?.post, prefilled]);

  // A subject link can open the composer with ?subject=slug. Apply it once the
  // academic structure is available, but never overwrite a user's selection.
  useEffect(() => {
    const slug = params.get('subject');
    if (!slug || values.subjectId || !structure.data) return;
    const match = structure.data.subjects.find((subject) => subject.slug === slug);
    if (match) setValues((current) => ({ ...current, subjectId: match.id }));
  }, [params, values.subjectId, structure.data]);

  useEffect(() => {
    if (editing) return;
    const requested = params.get('type');
    if (requested && POST_TYPES.includes(requested as PostType)) {
      setType(requested as PostType);
    }
  }, [editing, params]);

  function update<K extends keyof typeof values>(key: K, value: (typeof values)[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function chooseFiles(event: ChangeEvent<HTMLInputElement>) {
    setImageError(null);
    const selected = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (selected.length === 0) return;

    const available = MAX_IMAGES_PER_POST - images.length - pending.length;
    if (available <= 0) {
      setImageError(`You can attach up to ${MAX_IMAGES_PER_POST} images.`);
      return;
    }

    const accepted: PendingFile[] = [];
    for (const file of selected.slice(0, available)) {
      const problem = validateImageFile(file);
      if (problem) {
        setImageError(problem);
        continue;
      }
      accepted.push({
        key: `${file.name}-${file.lastModified}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        altText: '',
        progress: 0,
        error: null,
        uploading: false,
      });
    }
    if (selected.length > available) {
      setImageError(`Only ${available} more image${available === 1 ? '' : 's'} can be added.`);
    }
    setPending((current) => [...current, ...accepted]);
  }

  function setPendingAlt(key: string, altText: string) {
    setPending((current) =>
      current.map((item) => (item.key === key ? { ...item, altText } : item)),
    );
  }

  function removePending(key: string) {
    setPending((current) => current.filter((item) => item.key !== key));
  }

  async function uploadPending() {
    if (pending.length === 0) return;
    setImageError(null);
    for (const item of pending) {
      setPending((current) =>
        current.map((entry) =>
          entry.key === item.key
            ? { ...entry, uploading: true, progress: 0, error: null }
            : entry,
        ),
      );
      try {
        const media = await uploadImage(item.file, item.altText, (progress) => {
          setPending((current) =>
            current.map((entry) =>
              entry.key === item.key ? { ...entry, progress } : entry,
            ),
          );
        });
        setImages((current) => [...current, media]);
        setPending((current) => current.filter((entry) => entry.key !== item.key));
        notify('Image uploaded', {
          tone: 'success',
          message: `${item.file.name} is ready to publish.`,
        });
      } catch (caught) {
        setPending((current) =>
          current.map((entry) =>
            entry.key === item.key
              ? {
                  ...entry,
                  uploading: false,
                  error:
                    caught instanceof ApiError
                      ? caught.message
                      : 'The upload was interrupted. Try again.',
                }
              : entry,
          ),
        );
      }
    }
  }

  function removeImage(imageId: string) {
    setImages((current) => current.filter((image) => image.id !== imageId));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});
    setImageError(null);
    if (pending.some((item) => item.uploading)) {
      setError('Wait for the current image uploads to finish.');
      return;
    }
    if (pending.length > 0) {
      setError('Upload the selected images before publishing, or remove them.');
      return;
    }

    const tags = parseTags(values.tagsInput);
    const payload = {
      type,
      title: values.title,
      body: values.body,
      subjectId: values.subjectId,
      academicSessionId: values.academicSessionId || null,
      tags,
      imageIds: images.map((image) => image.id),
    };

    // Mirror the server's type-specific body and image requirements for
    // immediate, specific feedback, while collecting every field problem in
    // one pass so the composer never reveals errors one submit at a time.
    const minBody = type === 'image' ? 10 : 20;
    const issues: Record<string, string> = {};
    if (values.body.trim().length < minBody) {
      issues.body =
        type === 'image'
          ? 'Add a short, meaningful caption for the image.'
          : `Add at least ${minBody} characters of academic context.`;
    }

    const parsed = editing
      ? updatePostSchema.safeParse(payload)
      : createPostSchema.safeParse(payload);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!issues[key]) issues[key] = issue.message;
      }
    }

    const missingImage = type === 'image' && images.length === 0;
    if (issues.subjectId) issues.subjectId = 'Choose the subject this post belongs to.';
    if (missingImage) {
      setImageError('Image posts need at least one image.');
    }

    if (Object.keys(issues).length > 0) {
      setFieldErrors(issues);
      const order = ['title', 'subjectId', 'body', 'tags'];
      const firstKey = order.find((key) => issues[key]);
      if (firstKey) {
        const focusId = firstKey === 'subjectId' ? 'composer-subject' : `composer-${firstKey}`;
        document.getElementById(focusId)?.focus();
      }
      return;
    }
    if (missingImage || !parsed.success) return;

    setSaving(true);
    try {
      const response = editing
        ? await api.patch<{ post: PostDetail; message: string }>(`/posts/${id}`, parsed.data)
        : await api.post<{ post: PostDetail; message: string }>('/posts', parsed.data);
      notify(editing ? 'Post updated' : 'Post published', {
        tone: 'success',
        message: response.message,
      });
      navigate(`/posts/${response.post.id}`, { replace: true });
    } catch (caught) {
      if (caught instanceof ApiError) {
        setError(caught.message);
        setFieldErrors(caught.fields);
        if (caught.fields.images || caught.fields.imageIds) {
          setImageError(caught.fields.images ?? caught.fields.imageIds ?? null);
        }
      } else {
        setError('The post could not be saved. Please try again.');
      }
    } finally {
      setSaving(false);
    }
  }

  if (editing && existing.loading) {
    return (
      <div className={styles.loading}>
        <Skeleton height={48} />
        <Skeleton height={480} />
      </div>
    );
  }

  if (editing && existing.error) {
    return (
      <>
        <Link to="/feed" className={styles.back}>
          <ArrowLeft size={14} aria-hidden="true" /> Return to the feed
        </Link>
        <ErrorState message={existing.error.message} onRetry={existing.reload} />
      </>
    );
  }

  if (editing && existing.data && !existing.data.post.canEdit) {
    return (
      <div className={styles.forbidden}>
        <h1>You cannot edit this post.</h1>
        <p>Only the author can edit a published post.</p>
        <Link to={`/posts/${id}`}>Back to the post</Link>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <PageHeader
        eyebrow={editing ? 'Revise your contribution' : 'New contribution'}
        title={editing ? 'Edit post' : 'Write a post'}
        lede={
          editing
            ? 'Update the explanation, add context, or correct an image description. The post will be marked edited.'
            : 'Give your question or explanation the course context a classmate needs. Clarity is more useful than length.'
        }
        actions={
          <Link to={editing ? `/posts/${id}` : '/feed'} className={styles.cancelTop}>
            Cancel
          </Link>
        }
      />

      {editing && existing.data ? (
        <div className={styles.editNotice}>
          <PostTypeTag type={existing.data.post.type} />
          <span>
            The post type cannot be changed after publishing. You can update the
            title, body, subject, tags, and images.
          </span>
        </div>
      ) : null}

      <form className={styles.layout} onSubmit={(event) => void submit(event)} noValidate>
        <div className={styles.main}>
          <section className={styles.card}>
            {!editing ? (
              <>
                <h2 className={styles.cardTitle}>What are you sharing?</h2>
                <div className={styles.typeGrid} role="radiogroup" aria-label="Post type">
                  {POST_TYPES.map((value) => {
                    const Icon = POST_TYPE_ICON[value];
                    const meta = POST_TYPE_META[value];
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={type === value}
                        className={type === value ? styles.typeActive : styles.typeOption}
                        onClick={() => {
                          setType(value);
                          setFieldErrors({});
                          setImageError(null);
                        }}
                      >
                        <span className={styles.typeIcon} aria-hidden="true">
                          <Icon size={17} />
                        </span>
                        <span>
                          <strong>{meta.label}</strong>
                          <span>{meta.description}</span>
                        </span>
                        {type === value ? (
                          <Check size={14} className={styles.typeCheck} aria-hidden="true" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : null}

            {error ? (
              <p className={ui.formError} role="alert">
                {error}
              </p>
            ) : null}

            <Field
              label={type === 'question' ? 'Your question' : 'Title'}
              htmlFor="composer-title"
              hint={`${140 - values.title.length} characters remaining. A specific title is easier to answer.`}
              error={fieldErrors.title}
            >
              <input
                id="composer-title"
                className={ui.input}
                value={values.title}
                onChange={(event) => update('title', event.target.value)}
                placeholder={
                  type === 'question'
                    ? 'What are you trying to understand?'
                    : POST_TYPE_META[type].prompt
                }
                maxLength={140}
                required
              />
            </Field>

            <div className={styles.row}>
              <Field
                label="Subject"
                htmlFor="composer-subject"
                hint="The course this belongs to."
                error={fieldErrors.subjectId}
              >
                <select
                  id="composer-subject"
                  className={ui.select}
                  value={values.subjectId}
                  onChange={(event) => update('subjectId', event.target.value)}
                  required
                >
                  <option value="">
                    {structure.loading ? 'Loading subjects…' : 'Choose a subject'}
                  </option>
                  {subjectOptions.map((subject) => (
                    <option key={subject.id} value={subject.id}>
                      {subject.code} — {subject.name}
                    </option>
                  ))}
                </select>
              </Field>

              <Field
                label="Academic session"
                htmlFor="composer-session"
                hint="Optional, but keeps answers in context."
                error={fieldErrors.academicSessionId}
              >
                <select
                  id="composer-session"
                  className={ui.select}
                  value={values.academicSessionId}
                  onChange={(event) => update('academicSessionId', event.target.value)}
                >
                  <option value="">Not specified</option>
                  {structure.data?.sessions.map((session) => (
                    <option key={session.id} value={session.id}>
                      {session.name}
                      {session.isCurrent ? ' (current)' : ''}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            {activeSubject ? (
              <p className={styles.subjectContext}>
                Posting in <strong>{activeSubject.code}</strong> · {activeSubject.name} ·{' '}
                {activeSubject.department.code}
              </p>
            ) : null}

            <Field
              label={type === 'image' ? 'Caption and context' : 'Details'}
              htmlFor="composer-body"
              hint="Markdown is supported for lists, quotes, code, and formulas. Explain the reasoning, not only the result."
              error={fieldErrors.body}
            >
              <textarea
                id="composer-body"
                className={styles.editor}
                value={values.body}
                onChange={(event) => update('body', event.target.value)}
                placeholder={
                  type === 'question'
                    ? 'What have you tried? Where exactly does it stop making sense? Include the course, concept, and any relevant working.'
                    : type === 'knowledge'
                      ? 'Write the explanation you wish existed: the steps, the reasoning, and the result.'
                      : type === 'image'
                        ? 'Describe what the image shows and the concept it helps explain.'
                        : 'Open the conversation with the context a classmate needs to respond thoughtfully.'
                }
                rows={16}
                maxLength={12000}
                required
              />
            </Field>
            <div className={styles.editorMeta}>
              <span>{values.body.length} / 12,000</span>
              <span>Markdown supported</span>
            </div>

            <Field
              label="Tags"
              htmlFor="composer-tags"
              hint="Up to 5 short tags, separated by spaces or commas, e.g. integration limits study-notes."
              error={fieldErrors.tags}
            >
              <input
                id="composer-tags"
                className={ui.input}
                value={values.tagsInput}
                onChange={(event) => update('tagsInput', event.target.value)}
                placeholder="integration, limits, study-notes"
                autoComplete="off"
              />
            </Field>
            {parseTags(values.tagsInput).length > 0 ? (
              <div className={styles.tagPreview} role="group" aria-label="Tag preview">
                {parseTags(values.tagsInput).map((tag) => (
                  <span key={tag}>#{tag}</span>
                ))}
              </div>
            ) : null}
          </section>

          <section className={styles.card}>
            <div className={styles.imageHead}>
              <div>
                <h2 className={styles.cardTitle}>Academic images</h2>
                <p className={styles.cardNote}>
                  Up to {MAX_IMAGES_PER_POST} images, JPEG, PNG, or WebP, {MAX_IMAGE_MB} MB each.
                  Every image is re-encoded, stripped of metadata, and served
                  through an authorized endpoint.
                </p>
              </div>
              <button
                type="button"
                className={styles.addImage}
                onClick={() => fileInput.current?.click()}
                disabled={images.length + pending.length >= MAX_IMAGES_PER_POST}
              >
                <ImagePlus size={15} aria-hidden="true" />
                Add images
              </button>
              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="srOnly"
                aria-label="Add images"
                onChange={chooseFiles}
                tabIndex={-1}
              />
            </div>

            {imageError ? (
              <p className={ui.formError} role="alert">
                {imageError}
              </p>
            ) : null}
            {fieldErrors.imageIds ? (
              <p className={styles.imageError} role="alert">
                {fieldErrors.imageIds}
              </p>
            ) : null}

            {images.length > 0 ? (
              <div className={styles.imageGrid}>
                {images.map((image) => (
                  <figure key={image.id} className={styles.imageCard}>
                    <img
                      src={image.thumbUrl}
                      alt={image.altText || 'Attached academic image'}
                      width={image.width}
                      height={image.height}
                      loading="lazy"
                    />
                    <figcaption>
                      <span className={styles.altText}>
                        {image.altText || 'Alt text will be generated from the post title.'}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeImage(image.id)}
                        aria-label={`Remove image: ${image.altText || 'attached image'}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    </figcaption>
                  </figure>
                ))}
              </div>
            ) : (
              <p className={styles.noImages}>
                {type === 'image'
                  ? 'Image posts need at least one image before publishing.'
                  : 'No images attached. Images are optional for this post type.'}
              </p>
            )}

            {pending.length > 0 ? (
              <div className={styles.pending}>
                <div className={styles.pendingHead}>
                  <h3>Ready to upload</h3>
                  <button
                    type="button"
                    className={styles.uploadButton}
                    onClick={() => void uploadPending()}
                    disabled={pending.some((item) => item.uploading)}
                  >
                    {pending.some((item) => item.uploading) ? (
                      <Loader2 size={14} className={styles.spinning} aria-hidden="true" />
                    ) : (
                      <Upload size={14} aria-hidden="true" />
                    )}
                    Upload {pending.length === 1 ? 'image' : `${pending.length} images`}
                  </button>
                </div>
                <ul>
                  {pending.map((item) => (
                    <li key={item.key} className={styles.pendingItem}>
                      <div className={styles.pendingCopy}>
                        <span className={styles.pendingName}>{item.file.name}</span>
                        <label htmlFor={`alt-${item.key}`} className={styles.pendingLabel}>
                          Alt text — describe what the image shows
                        </label>
                        <input
                          id={`alt-${item.key}`}
                          className={styles.pendingAlt}
                          value={item.altText}
                          onChange={(event) => setPendingAlt(item.key, event.target.value)}
                          maxLength={180}
                          placeholder="e.g. Free-body diagram for the block on an inclined plane"
                          disabled={item.uploading}
                        />
                        {item.uploading ? (
                          <span className={styles.progress} role="status">
                            Uploading… {item.progress}%
                            <span
                              className={styles.progressBar}
                              style={{ width: `${item.progress}%` }}
                            />
                          </span>
                        ) : null}
                        {item.error ? (
                          <span className={styles.typeError} role="alert">
                            {item.error}
                          </span>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        className={styles.removePending}
                        onClick={() => removePending(item.key)}
                        disabled={item.uploading}
                        aria-label={`Remove ${item.file.name}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>

          <div className={styles.submitBar}>
            <Link to={editing ? `/posts/${id}` : '/feed'} className={styles.cancelButton}>
              Cancel
            </Link>
            <button type="submit" className={styles.publishButton} disabled={saving}>
              {saving ? (
                <>
                  <Loader2 size={15} className={styles.spinning} aria-hidden="true" />
                  {editing ? 'Saving…' : 'Publishing…'}
                </>
              ) : editing ? (
                'Save changes'
              ) : (
                'Publish post'
              )}
            </button>
          </div>
        </div>

        <aside className={styles.aside} aria-label="Writing guidance">
          <section className={styles.asideCard}>
            <SectionLabel>Before publishing</SectionLabel>
            <ul className={styles.checklist}>
              <li>
                <Check size={13} aria-hidden="true" />
                Use the exact course and session.
              </li>
              <li>
                <Check size={13} aria-hidden="true" />
                State what you tried, not only the result.
              </li>
              <li>
                <Check size={13} aria-hidden="true" />
                Write descriptive alt text for every image.
              </li>
              <li>
                <Check size={13} aria-hidden="true" />
                Keep other students' private information out.
              </li>
            </ul>
          </section>

          <section className={styles.asideCard}>
            <SectionLabel>What happens next</SectionLabel>
            <p className={styles.asideBody}>
              Your post appears in the feed and its subject hub immediately.
              Classmates can upvote it, comment, and—for questions—write
              structured answers.
            </p>
            <p className={styles.asideBody}>
              Upvotes are engagement, not correctness. The person who asked can
              accept one answer; approved faculty can separately verify answers.
            </p>
          </section>

          <section className={`${styles.asideCard} ${styles.etiquette}`}>
            <p className={styles.etiquetteTitle}>Academic integrity</p>
            <p>
              Share reasoning and sources. Do not upload someone else's work
              without permission, and do not post exam content that is not
              permitted to circulate.
            </p>
          </section>

          {editing && existing.data ? (
            <Link to={`/posts/${existing.data.post.id}`} className={styles.previewLink}>
              <RefreshCw size={13} aria-hidden="true" />
              View the published post
            </Link>
          ) : null}
        </aside>
      </form>
    </div>
  );
}
