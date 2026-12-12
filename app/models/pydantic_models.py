from datetime import datetime
from typing import Annotated, Generic, Optional, TypeVar

from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field
from pydantic.alias_generators import to_camel


class CamelModel(BaseModel):
    # json uses camelCase (displayName), python uses snake_case (display_name)
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True,
                              from_attributes=True)


Email = Annotated[EmailStr, AfterValidator(str.lower)]
Password = Annotated[str, Field(min_length=8, max_length=128)]
Name = Annotated[str, Field(min_length=1, max_length=255)]

T = TypeVar("T")


class CursorPage(CamelModel, Generic[T]):
    items: list[T]
    next_cursor: Optional[str] = None


# ---------- auth ----------
class RegisterRequest(CamelModel):
    display_name: Name
    email: Email
    password: Password


class LoginRequest(CamelModel):
    email: Email
    password: str


class GoogleLoginRequest(CamelModel):
    id_token: str


class ForgotPasswordRequest(CamelModel):
    email: Email


class ResetPasswordRequest(CamelModel):
    token: str
    new_password: Password


class ChangePasswordRequest(CamelModel):
    current_password: str
    new_password: Password


class SetPasswordRequest(CamelModel):
    new_password: Password


class Message(CamelModel):
    message: str


# ---------- users ----------
class UserPublic(CamelModel):
    # what other people can see about a user
    id: int
    display_name: str
    bio: str = ""
    photo_url: Optional[str] = None


class UserOut(UserPublic):
    # your own profile, including preferences
    email: str
    role: str
    email_verified: bool
    has_password: bool  # false for google-only accounts
    home_page: str
    density: str
    theme: str
    language: str
    default_answer_style: str
    default_course_id: Optional[int] = None
    show_notifications: bool
    confirm_course_removal: bool
    reduce_motion: bool
    created_at: datetime


class UserUpdate(CamelModel):
    # all optional so the client only sends what changed
    display_name: Optional[Name] = None
    bio: Optional[str] = Field(default=None, max_length=300)
    photo_url: Optional[str] = None
    home_page: Optional[str] = None
    density: Optional[str] = None
    theme: Optional[str] = None
    language: Optional[str] = None
    default_answer_style: Optional[str] = None
    default_course_id: Optional[int] = None
    show_notifications: Optional[bool] = None
    confirm_course_removal: Optional[bool] = None
    reduce_motion: Optional[bool] = None


class AuthResponse(CamelModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ---------- courses ----------
class CourseCreate(CamelModel):
    code: str = Field(min_length=1, max_length=50)
    title: Name
    instructor: Optional[str] = None
    color: Optional[str] = None


class CourseUpdate(CamelModel):
    # no code here, it can't change after creation
    title: Optional[Name] = None
    instructor: Optional[str] = None
    color: Optional[str] = None


class CourseOut(CamelModel):
    id: int
    code: str
    title: str
    instructor: Optional[str] = None
    color: Optional[str] = None


# ---------- subjects ----------
class SubjectOut(CamelModel):
    code: str
    name: str
    is_active: bool


# ---------- files ----------
class FileOut(CamelModel):
    id: int
    course_id: Optional[int] = None
    post_id: Optional[int] = None
    name: str
    mime_type: str
    size_bytes: int
    gdrive_view_url: Optional[str] = None
    gdrive_download_url: Optional[str] = None
    created_at: datetime


# ---------- posts ----------
class PostCreate(CamelModel):
    name: Name
    description: Optional[str] = None
    language: Optional[str] = None
    subject_tag: Optional[str] = None
    course_id: Optional[int] = None
    file_ids: list[int] = []  # workspace files to attach


class PostUpdate(CamelModel):
    name: Optional[Name] = None
    description: Optional[str] = None
    language: Optional[str] = None
    subject_tag: Optional[str] = None
    course_id: Optional[int] = None


class PostOut(CamelModel):
    id: int
    author: UserPublic
    course_id: Optional[int] = None
    name: str
    description: Optional[str] = None
    language: Optional[str] = None
    subject_tag: Optional[str] = None
    like_count: int
    files: list[FileOut] = []
    liked_by_me: bool = False  # filled in the route, not a db column
    saved_by_me: bool = False
    created_at: datetime


class TokenResponse(CamelModel):
    access_token: str
    token_type: str = "bearer"


class Detail(CamelModel):
    detail: str  # shape of every error: {"detail": "message"}
