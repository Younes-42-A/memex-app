import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import (BigInteger, Boolean, CheckConstraint, DateTime, FetchedValue,
                        ForeignKey, Identity, Index, Integer, String, Text,
                        UniqueConstraint, Uuid, func, text)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    # every datetime column is timestamptz
    type_annotation_map = {datetime: DateTime(timezone=True)}


def pk():
    return mapped_column(BigInteger, Identity(always=True), primary_key=True)


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role IN ('student', 'admin')", name="users_role_check"),
        CheckConstraint("password_hash IS NOT NULL OR google_id IS NOT NULL",
                        name="users_has_login_method"),
        Index("users_email_unique_idx", text("lower(email)"), unique=True),
    )

    id: Mapped[int] = pk()
    display_name: Mapped[str] = mapped_column(String(255))
    email: Mapped[str] = mapped_column(String(255))
    password_hash: Mapped[Optional[str]] = mapped_column(String(255))  # empty for google-only users
    google_id: Mapped[Optional[str]] = mapped_column(String(255), unique=True)
    role: Mapped[str] = mapped_column(String(10), server_default="student")
    bio: Mapped[str] = mapped_column(String(300), server_default="")
    photo_url: Mapped[Optional[str]] = mapped_column(Text)
    email_verified: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))

    # preferences
    home_page: Mapped[str] = mapped_column(String(50), server_default="dashboard")
    density: Mapped[str] = mapped_column(String(20), server_default="comfortable")
    theme: Mapped[str] = mapped_column(String(20), server_default="dark")
    language: Mapped[str] = mapped_column(String(10), server_default="en")
    default_answer_style: Mapped[str] = mapped_column(String(20), server_default="balanced")
    # use_alter because users and courses point at each other
    default_course_id: Mapped[Optional[int]] = mapped_column(
        BigInteger, ForeignKey("courses.id", ondelete="SET NULL",
                               name="users_default_course_fk", use_alter=True))
    show_notifications: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    confirm_course_removal: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    reduce_motion: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))

    # we only keep hashes of these tokens, never the raw value
    password_reset_token_hash: Mapped[Optional[str]] = mapped_column(String(255))
    password_reset_expires_at: Mapped[Optional[datetime]]
    email_verification_token_hash: Mapped[Optional[str]] = mapped_column(String(255))
    email_verification_expires_at: Mapped[Optional[datetime]]

    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    # the db trigger updates this, FetchedValue just tells sqlalchemy to re-read it
    updated_at: Mapped[datetime] = mapped_column(server_default=func.now(),
                                                 server_onupdate=FetchedValue())
    last_login_at: Mapped[Optional[datetime]]

    @property
    def has_password(self) -> bool:
        return self.password_hash is not None


class Course(Base):
    __tablename__ = "courses"
    __table_args__ = (UniqueConstraint("user_id", "code"),)

    id: Mapped[int] = pk()
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"))
    code: Mapped[str] = mapped_column(String(50))
    title: Mapped[str] = mapped_column(String(255))
    instructor: Mapped[Optional[str]] = mapped_column(String(255))
    color: Mapped[Optional[str]] = mapped_column(String(30))
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class Subject(Base):
    __tablename__ = "subjects"

    id: Mapped[int] = pk()
    code: Mapped[str] = mapped_column(String(10), unique=True)
    name: Mapped[str] = mapped_column(String(100))
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class FeedPost(Base):
    __tablename__ = "feed_posts"
    __table_args__ = (CheckConstraint("like_count >= 0", name="feed_posts_like_count_check"),)

    id: Mapped[int] = pk()
    author_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"))
    course_id: Mapped[Optional[int]] = mapped_column(
        BigInteger, ForeignKey("courses.id", ondelete="SET NULL"))
    name: Mapped[str] = mapped_column(String(255))
    description: Mapped[Optional[str]] = mapped_column(Text)
    language: Mapped[Optional[str]] = mapped_column(String(10))
    subject_tag: Mapped[Optional[str]] = mapped_column(
        String(10), ForeignKey("subjects.code", ondelete="SET NULL", onupdate="CASCADE"))
    like_count: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    hidden_at: Mapped[Optional[datetime]]  # set by an admin to hide the post
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(server_default=func.now(),
                                                 server_onupdate=FetchedValue())

    author: Mapped["User"] = relationship()
    files: Mapped[list["File"]] = relationship(back_populates="post", passive_deletes=True)


class File(Base):
    """post_id empty = private workspace file, post_id set = attachment copy on a post."""
    __tablename__ = "files"
    __table_args__ = (CheckConstraint("size_bytes >= 0", name="files_size_bytes_check"),)

    id: Mapped[int] = pk()
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"))
    course_id: Mapped[Optional[int]] = mapped_column(
        BigInteger, ForeignKey("courses.id", ondelete="SET NULL"))
    post_id: Mapped[Optional[int]] = mapped_column(
        BigInteger, ForeignKey("feed_posts.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(String(255))
    mime_type: Mapped[str] = mapped_column(String(100))
    size_bytes: Mapped[int] = mapped_column(BigInteger)

    gdrive_file_id: Mapped[Optional[str]] = mapped_column(String(100))
    gdrive_view_url: Mapped[Optional[str]] = mapped_column(String(300))
    gdrive_download_url: Mapped[Optional[str]] = mapped_column(String(300))
    gdrive_folder_id: Mapped[Optional[str]] = mapped_column(String(100))

    created_at: Mapped[datetime] = mapped_column(server_default=func.now())

    post: Mapped[Optional["FeedPost"]] = relationship(back_populates="files")


class RefreshToken(Base):
    """One row per login session. We only keep the hash of the token."""
    __tablename__ = "refresh_tokens"
    __table_args__ = (Index("refresh_tokens_user_idx", "user_id"),
                      Index("refresh_tokens_family_idx", "family_id"))

    id: Mapped[int] = pk()
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"))
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    family_id: Mapped[uuid.UUID] = mapped_column(Uuid)  # every rotation of one login shares this
    expires_at: Mapped[datetime]
    revoked_at: Mapped[Optional[datetime]]
    user_agent: Mapped[Optional[str]] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
