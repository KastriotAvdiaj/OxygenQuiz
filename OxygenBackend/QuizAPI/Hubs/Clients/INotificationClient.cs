using QuizAPI.DTOs.Notification;

namespace QuizAPI.Hubs.Clients
{
    /// <summary>Strongly-typed methods the server can invoke on a connected notification client.</summary>
    public interface INotificationClient
    {
        Task ReceiveNotification(NotificationDTO notification);

        /// <summary>A friend wrote. Only who: the client fetches the text itself.</summary>
        Task MessageReceived(Guid fromUserId);

        /// <summary>A friend is writing to this person. No "stopped": the client lets it lapse.</summary>
        Task FriendTyping(Guid fromUserId);

        /// <summary>Someone wants to be friends. Not a bell notification: the request itself waits in the friends panel.</summary>
        Task FriendRequestReceived(string fromUsername);
    }
}
