//go:build darwin

package service

import "golang.org/x/sys/unix"

func publishLocalRepository(stagingPath, targetPath string) error {
	return unix.RenameatxNp(unix.AT_FDCWD, stagingPath, unix.AT_FDCWD, targetPath, unix.RENAME_EXCL)
}
