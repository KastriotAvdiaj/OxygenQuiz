using QuizAPI.DTOs.Notification;

namespace QuizAPI.Hubs.Clients
{
    /// <summary>Strongly-typed methods the server can invoke on a connected notification client.</summary>
    public interface INotificationClient
    {
        Task ReceiveNotification(NotificationDTO notification);

        /// <summary>
        /// A friend wrote. Only who: the open conversation fetches the text itself. <paramref name="first"/>:
        /// nothing of theirs was waiting, so this one is worth a toast.
        /// </summary>
        Task MessageReceived(Guid fromUserId, string fromUsername, bool first);

        /// <summary>A friend is writing to this person. No "stopped": the client lets it lapse.</summary>
        Task FriendTyping(Guid fromUserId);

        /// <summary>Someone wants to be friends. Not a bell notification: the request itself waits in the friends panel.</summary>
        Task FriendRequestReceived(string fromUsername);
    }
}
