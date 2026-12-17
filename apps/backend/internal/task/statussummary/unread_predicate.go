package statussummary

import (
	"reflect"
	"strings"
	"time"

	"github.com/kandev/kandev/internal/task/models"
)

// unreadVisibleMessageTypes is the transcript-visible type set. It must equal
// apps/packages/types/src/unread-message-visible-types.json, which the web
// transcript filter reads; the contract test enforces exact equality.
var unreadVisibleMessageTypes = map[models.MessageType]struct{}{
	models.MessageTypeMessage:         {},
	models.MessageTypeContent:         {},
	models.MessageTypeToolCall:        {},
	models.MessageTypeToolRead:        {},
	models.MessageTypeToolEdit:        {},
	models.MessageTypeToolExecute:     {},
	models.MessageTypeToolSearch:      {},
	models.MessageTypeProgress:        {},
	models.MessageTypeStatus:          {},
	models.MessageTypeError:           {},
	models.MessageTypeThinking:        {},
	models.MessageTypeTodo:            {},
	models.MessageTypeScriptExecution: {},
	models.MessageTypeAgentPlan:       {},
}

// UnreadCandidateMessageTypes limits the repository scan to possible answer rows.
func UnreadCandidateMessageTypes() []string {
	return []string{"", string(models.MessageTypeContent), string(models.MessageTypeMessage)}
}

// IsUnreadQualifyingMessage validates answer content. The owning turn must
// separately identify this row as its successfully delivered final reply.
func IsUnreadQualifyingMessage(authorType, messageType, content string, metadata map[string]interface{}) bool {
	return strings.TrimSpace(content) != "" && isAnswerCandidate(authorType, messageType, metadata)
}

func isAnswerCandidate(authorType, messageType string, metadata map[string]interface{}) bool {
	if authorType != string(models.MessageAuthorAgent) {
		return false
	}
	if messageType != "" && messageType != string(models.MessageTypeMessage) && messageType != string(models.MessageTypeContent) {
		return false
	}
	if stringField(metadata, "phase") == "commentary" || stringField(metadata, "parent_tool_call_id") != "" {
		return false
	}
	return !boolValue(metadata["recovery_actions"]) && !isSliceValue(metadata["actions"])
}

// isSliceValue matches a JSON array whether it was decoded from storage
// ([]interface{}) or carried in-process with a concrete element type.
func isSliceValue(value interface{}) bool {
	if value == nil {
		return false
	}
	kind := reflect.TypeOf(value).Kind()
	return kind == reflect.Slice || kind == reflect.Array
}

// UnreadRank orders transcript messages by (created_at, id), the order the
// read-cursor write guard uses. CreatedAt is normalized to UTC microseconds so
// a nanosecond event timestamp and its database value compare equal.
type UnreadRank struct {
	ID        string
	CreatedAt time.Time
}

// NewUnreadRank builds a normalized rank.
func NewUnreadRank(id string, createdAt time.Time) UnreadRank {
	if createdAt.IsZero() {
		return UnreadRank{ID: id}
	}
	return UnreadRank{ID: id, CreatedAt: createdAt.UTC().Truncate(time.Microsecond)}
}

// After reports whether r is strictly later than other. Equal ids are the
// same message regardless of timestamp precision.
func (r UnreadRank) After(other UnreadRank) bool {
	if r.ID == other.ID {
		return false
	}
	if !r.CreatedAt.Equal(other.CreatedAt) {
		return r.CreatedAt.After(other.CreatedAt)
	}
	return strings.Compare(r.ID, other.ID) > 0
}

// SessionUnreadState is one session's read cursor rank and its newest
// qualifying rank. A session without a cursor has a zero Read rank, so any
// qualifying message makes it unread; Newest is zero when nothing qualifies.
// Newest equals Read when nothing qualifies after a cursor. A cursor whose
// message was deleted has a zero CreatedAt.
type SessionUnreadState struct {
	Read   UnreadRank
	Newest UnreadRank
}

// Unread reports whether the newest qualifying message is after the cursor.
func (s SessionUnreadState) Unread() bool {
	return s.Newest.After(s.Read)
}
