import {
  Flag,
  Heart,
  Image as ImageIcon,
  MessageCircle,
  Pin,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { FeedbackBanner } from '../components/ui/FeedbackBanner';
import { db } from '../services/firebase';
import { getFriendlyErrorMessage } from '../services/firestoreErrors';
import {
  addCommunityComment,
  createCommunityPost,
  deleteCommunityComment,
  deleteCommunityPost,
  reportCommunityPost,
  togglePostLike,
  uploadPortalFile,
} from '../services/portalService';
import type { UserProfile } from '../types/domora';
import type { CommunityCategory, CommunityComment, CommunityPost, UnitMembership } from '../types/portal';
import { COMMUNITY_CATEGORY_LABELS, formatRelativePt, getInitials } from './portalUtils';

interface ResidentCommunityPageProps {
  profile: UserProfile;
  condominiumId: string;
  activeMembership: UnitMembership | null;
  posts: CommunityPost[];
  onRefresh: () => void;
}

const CATEGORIES: ('all' | CommunityCategory)[] = [
  'all',
  'notices',
  'general',
  'events',
  'security',
  'maintenance',
  'suggestions',
];

export function ResidentCommunityPage({
  profile,
  condominiumId,
  activeMembership,
  posts,
  onRefresh,
}: ResidentCommunityPageProps) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const isPublishing = pathname.endsWith('/publicar');

  const [categoryFilter, setCategoryFilter] = useState<'all' | CommunityCategory>('all');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Publish state
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<CommunityCategory>('general');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);

  // Comments modal
  const [activePost, setActivePost] = useState<CommunityPost | null>(null);
  const [comments, setComments] = useState<CommunityComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [loadingComments, setLoadingComments] = useState(false);

  const visiblePosts = useMemo(() => {
    const filtered = posts
      .filter((p) => p.status === 'active')
      .filter((p) => (categoryFilter === 'all' ? true : p.category === categoryFilter));
    return filtered.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      const tA = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
      const tB = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
      return tB - tA;
    });
  }, [posts, categoryFilter]);

  useEffect(() => {
    if (!activePost) return;
    let alive = true;
    const load = async () => {
      setLoadingComments(true);
      try {
        const snap = await getDocs(
          query(
            collection(db, 'community_comments'),
            where('companyId', '==', activePost.companyId),
            where('postId', '==', activePost.id),
            limit(100),
          ),
        );
        if (!alive) return;
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityComment, 'id'>) }))
          .filter((c) => c.status === 'active')
          .sort((a, b) => {
            const tA = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
            const tB = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
            return tA - tB;
          });
        setComments(list);
      } catch {
        if (alive) setComments([]);
      } finally {
        if (alive) setLoadingComments(false);
      }
    };
    void load();
    return () => {
      alive = false;
    };
  }, [activePost]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() || !condominiumId) return;
    setPublishing(true);
    setFeedback(null);
    try {
      let photoUrl = '';
      let photoName = '';
      if (photoFile) {
        const up = await uploadPortalFile({
          companyId: profile.companyId,
          condominiumId,
          folder: 'community',
          file: photoFile,
          imagesOnly: true,
        });
        photoUrl = up.url;
        photoName = up.fileName;
      }
      await createCommunityPost(profile, {
        companyId: profile.companyId,
        condominiumId,
        authorUnitLabel: activeMembership?.unitLabel,
        category,
        title,
        content,
        photoUrl,
        photoName,
      });
      setTitle('');
      setContent('');
      if (photoPreview) URL.revokeObjectURL(photoPreview);
      setPhotoFile(null);
      setPhotoPreview(null);
      setFeedback({ type: 'success', message: 'Publicação partilhada com a comunidade.' });
      onRefresh();
      navigate('/morador/comunidade');
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setPublishing(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePost || !commentText.trim()) return;
    try {
      await addCommunityComment(profile, {
        companyId: activePost.companyId,
        condominiumId: activePost.condominiumId,
        postId: activePost.id,
        authorUnitLabel: activeMembership?.unitLabel,
        content: commentText,
      });
      setCommentText('');
      // Re-fetch comments quickly
      const snap = await getDocs(
        query(
          collection(db, 'community_comments'),
          where('companyId', '==', activePost.companyId),
          where('postId', '==', activePost.id),
          limit(100),
        ),
      );
      setComments(
        snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityComment, 'id'>) }))
          .filter((c) => c.status === 'active'),
      );
      onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    }
  };

  if (isPublishing) {
    return (
      <div className="space-y-5 max-w-2xl">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold">Nova publicação</h1>
          <Link to="/morador/comunidade" className="text-xs font-medium text-[#5C6A7D] dark:text-white/65 hover:underline">
            Cancelar
          </Link>
        </div>

        {feedback && (
          <FeedbackBanner type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
        )}

        <form
          onSubmit={handlePublish}
          className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-5 sm:p-6 space-y-4"
        >
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#26364B] dark:text-white/80">Categoria</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as CommunityCategory)}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
            >
              {(Object.keys(COMMUNITY_CATEGORY_LABELS) as CommunityCategory[]).map((k) => (
                <option key={k} value={k}>
                  {COMMUNITY_CATEGORY_LABELS[k]}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#26364B] dark:text-white/80">Título (opcional)</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Encontro de vizinhos no sábado"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#26364B] dark:text-white/80">Mensagem</label>
            <textarea
              required
              rows={5}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Partilhe avisos, sugestões ou acontecimentos do condomínio. Evite expor dados pessoais ou financeiros."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
            />
          </div>

          <div className="space-y-2">
            <label className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D] cursor-pointer hover:border-[#C5A46D]">
              <ImageIcon className="w-4 h-4 text-[#C5A46D]" />
              <span>{photoFile ? photoFile.name : 'Adicionar fotografia'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  if (photoPreview) URL.revokeObjectURL(photoPreview);
                  setPhotoFile(f);
                  setPhotoPreview(f ? URL.createObjectURL(f) : null);
                }}
              />
            </label>
            {photoPreview && (
              <img
                src={photoPreview}
                alt="Pré-visualização"
                className="max-h-56 w-full object-cover rounded-xl border border-[#E2E6EC] dark:border-white/10"
              />
            )}
          </div>

          <button
            type="submit"
            disabled={publishing}
            className="w-full px-5 py-3 text-sm font-semibold rounded-xl bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C] disabled:opacity-60"
          >
            {publishing ? 'A publicar...' : 'Publicar no feed'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-5 relative">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-0.5">
          <h1 className="text-2xl font-semibold tracking-tight">Comunidade</h1>
          <p className="text-sm text-[#5C6A7D] dark:text-white/65">
            Rede privada dos moradores e comunicados oficiais.
          </p>
        </div>
        <Link
          to="/morador/comunidade/publicar"
          className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-xl bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C] shrink-0"
        >
          <Plus className="w-4 h-4" />
          Publicar
        </Link>
      </div>

      {feedback && (
        <FeedbackBanner type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      )}

      {/* Category Filter */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`px-3.5 py-2 text-xs font-medium rounded-xl whitespace-nowrap transition-colors ${
              categoryFilter === cat
                ? 'bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C]'
                : 'bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 text-[#5C6A7D] dark:text-white/70'
            }`}
          >
            {cat === 'all' ? 'Todos' : COMMUNITY_CATEGORY_LABELS[cat]}
          </button>
        ))}
      </div>

      {/* Feed Cards (inspired by image_02822bf7.png) */}
      <div className="space-y-4">
        {visiblePosts.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-10 text-center space-y-2">
            <MessageCircle className="w-7 h-7 text-[#C5A46D] mx-auto" />
            <p className="text-sm font-medium">Sem publicações nesta categoria.</p>
            <p className="text-xs text-[#5C6A7D] dark:text-white/60">
              Seja o primeiro a partilhar uma novidade com os vizinhos.
            </p>
          </div>
        ) : (
          visiblePosts.map((post) => {
            const liked = (post.likedBy || []).includes(profile.uid);
            const isOwn = post.authorId === profile.uid;
            return (
              <article
                key={post.id}
                className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 overflow-hidden"
              >
                {post.photoUrl && (
                  <img
                    src={post.photoUrl}
                    alt={post.title || 'Imagem da publicação'}
                    className="w-full max-h-72 object-cover bg-[#F4F5F7] dark:bg-[#0C1522]"
                  />
                )}
                <div className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-[#111C2C] dark:bg-[#C5A46D] text-white dark:text-[#111C2C] text-xs font-bold flex items-center justify-center shrink-0">
                        {getInitials(post.authorName)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate flex items-center gap-1.5">
                          {post.authorName}
                          {post.isOfficial && (
                            <ShieldCheck className="w-3.5 h-3.5 text-[#C5A46D] shrink-0" />
                          )}
                        </p>
                        <p className="text-xs text-[#5C6A7D] dark:text-white/55 truncate">
                          {COMMUNITY_CATEGORY_LABELS[post.category]}
                          {post.authorUnitLabel ? ` · ${post.authorUnitLabel}` : ''} · {formatRelativePt(post.createdAt)}
                        </p>
                      </div>
                    </div>
                    {post.pinned && <Pin className="w-4 h-4 text-[#C5A46D] shrink-0" />}
                  </div>

                  {post.title && <h2 className="text-base font-semibold">{post.title}</h2>}
                  <p className="text-sm text-[#26364B] dark:text-white/80 whitespace-pre-line leading-relaxed">
                    {post.content}
                  </p>

                  <div className="pt-3 border-t border-[#E2E6EC] dark:border-white/10 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        onClick={async () => {
                          await togglePostLike(post.id, profile.uid, liked);
                          onRefresh();
                        }}
                        className={`inline-flex items-center gap-1.5 text-xs font-medium transition-colors ${
                          liked ? 'text-rose-600 dark:text-rose-400' : 'text-[#5C6A7D] dark:text-white/65 hover:text-[#111C2C] dark:hover:text-white'
                        }`}
                      >
                        <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
                        <span className="tabular-nums">{(post.likedBy || []).length}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setActivePost(post)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5C6A7D] dark:text-white/65 hover:text-[#111C2C] dark:hover:text-white"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span className="tabular-nums">{post.commentsCount || 0}</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      {!isOwn && (
                        <button
                          type="button"
                          onClick={async () => {
                            await reportCommunityPost(post.id, profile.uid);
                            setFeedback({ type: 'success', message: 'Publicação sinalizada para moderação.' });
                          }}
                          aria-label="Denunciar publicação"
                          className="p-1.5 text-[#5C6A7D] dark:text-white/50 hover:text-rose-600"
                        >
                          <Flag className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {isOwn && (
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteCommunityPost(post.id);
                            setFeedback({ type: 'success', message: 'Publicação removida.' });
                            onRefresh();
                          }}
                          aria-label="Eliminar publicação"
                          className="p-1.5 text-[#5C6A7D] dark:text-white/50 hover:text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Comments Sheet / Modal */}
      {activePost && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#111C2C]/70 backdrop-blur-sm">
          <div className="w-full max-w-lg bg-white dark:bg-[#111C2C] text-[#111C2C] dark:text-white rounded-t-3xl sm:rounded-3xl max-h-[82vh] flex flex-col border border-[#E2E6EC] dark:border-white/10 shadow-2xl">
            <div className="p-4 px-5 border-b border-[#E2E6EC] dark:border-white/10 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Comentários</h3>
              <button type="button" onClick={() => setActivePost(null)} className="p-1.5 rounded-full hover:bg-[#F4F5F7] dark:hover:bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {loadingComments ? (
                <p className="text-xs text-[#5C6A7D] dark:text-white/60 text-center py-6">A carregar...</p>
              ) : comments.length === 0 ? (
                <p className="text-xs text-[#5C6A7D] dark:text-white/60 text-center py-6">
                  {activePost.commentsDisabled
                    ? 'Os comentários estão desactivados nesta publicação oficial.'
                    : 'Ainda sem comentários. Seja o primeiro a comentar.'}
                </p>
              ) : (
                comments.map((c) => (
                  <div key={c.id} className="p-3 rounded-xl bg-[#F4F5F7] dark:bg-[#1A283D] space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold">
                        {c.authorName}
                        {c.authorUnitLabel ? ` · ${c.authorUnitLabel}` : ''}
                      </p>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-[#5C6A7D] dark:text-white/50">{formatRelativePt(c.createdAt)}</span>
                        {c.authorId === profile.uid && (
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteCommunityComment(c);
                              setComments((prev) => prev.filter((x) => x.id !== c.id));
                              onRefresh();
                            }}
                            className="text-rose-500"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-[#26364B] dark:text-white/80">{c.content}</p>
                  </div>
                ))
              )}
            </div>

            {!activePost.commentsDisabled && (
              <form onSubmit={handleAddComment} className="p-4 border-t border-[#E2E6EC] dark:border-white/10 flex gap-2">
                <input
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Escreva um comentário..."
                  className="flex-1 px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
                />
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-xl bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C]"
                  aria-label="Enviar comentário"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Floating Compose Button on mobile */}
      <Link
        to="/morador/comunidade/publicar"
        aria-label="Nova publicação"
        className="sm:hidden fixed bottom-22 right-4 z-30 w-13 h-13 rounded-full bg-[#C5A46D] text-[#111C2C] shadow-lg flex items-center justify-center"
      >
        <Plus className="w-6 h-6" />
      </Link>
    </div>
  );
}
