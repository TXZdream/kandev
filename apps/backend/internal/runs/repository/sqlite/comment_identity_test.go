package sqlite

import "testing"

func TestCommentRunIdentity(t *testing.T) {
	wanted := map[string]struct{}{"a": {}, "b": {}}
	for _, tc := range []struct{ key, payload, want string }{
		{"task_comment:a", `{"comment_id":"b"}`, "a"},
		{"task_comment:a:retry:r", `{"comment_id":"b"}`, "b"},
		{"task_comment:a:retry:r", `{"comment_id":"other"}`, "a"},
		{"task_comment:other", `{"comment_id":"b"}`, "b"},
		{"", `{"comment_id":42}`, ""},
	} {
		if got := commentIDFromRun(tc.key, tc.payload, wanted); got != tc.want {
			t.Errorf("%q got %q, want %q", tc.key, got, tc.want)
		}
	}
	if n := testing.AllocsPerRun(100, func() { commentIDFromRun("task_comment:a", `{"comment_id":"b"}`, wanted) }); n != 0 {
		t.Errorf("canonical key lookup allocated %g times", n)
	}
}
